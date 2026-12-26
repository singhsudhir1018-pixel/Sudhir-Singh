import {
  collection,
  doc,
  getDocs,
  query,
  runTransaction,
  where,
} from 'firebase/firestore';
import { db } from './firebase';
import { InventoryItem, InventoryLog, Transaction } from '../types';
import { normalizeItemLots, summarizeLots } from './inventoryLotHelper';

export function isNonCashPaymentMethod(method?: string): boolean {
  return method === 'CREDIT' || method === 'ADVANCE';
}

export function getTxPartyDelta(
  tx: Pick<Transaction, 'amount' | 'paymentMethod' | 'partyBalanceEffect'>
): number {
  const amt = Number(tx.amount) || 0;
  if (
    tx.partyBalanceEffect === 'NONE' ||
    tx.partyBalanceEffect === 'SUPPLIER_ADVANCE_ADD' ||
    tx.partyBalanceEffect === 'SUPPLIER_ADVANCE_SETTLE'
  ) {
    return 0;
  }
  if (tx.partyBalanceEffect === 'ADD_DUE') return amt;
  if (tx.partyBalanceEffect === 'REDUCE_DUE') return -amt;
  // Legacy transactions without partyBalanceEffect
  return isNonCashPaymentMethod(tx.paymentMethod) ? amt : -amt;
}

export function getTxPartyAdvanceDelta(
  tx: Pick<Transaction, 'amount' | 'partyBalanceEffect'>
): number {
  const amt = Number(tx.amount) || 0;
  if (tx.partyBalanceEffect === 'SUPPLIER_ADVANCE_ADD') return amt;
  if (tx.partyBalanceEffect === 'SUPPLIER_ADVANCE_SETTLE') return -amt;
  return 0;
}

/**
 * Unified signed Supplier Khata delta:
 *  - Negative (-): we owe supplier (credit purchase, purchase from advance, or cash refund received)
 *  - Positive (+): supplier owes us (cash/bank payment or advance paid to supplier)
 */
export function getSupplierNetDelta(
  tx: Pick<Transaction, 'amount' | 'paymentMethod' | 'partyBalanceEffect'>
): number {
  const amt = Number(tx.amount) || 0;
  if (tx.partyBalanceEffect === 'NONE') return 0;
  if (tx.partyBalanceEffect === 'ADD_DUE') return -amt;
  if (tx.partyBalanceEffect === 'SUPPLIER_ADVANCE_SETTLE') return -amt;
  if (tx.partyBalanceEffect === 'REDUCE_DUE') return amt;
  if (tx.partyBalanceEffect === 'SUPPLIER_ADVANCE_ADD') return amt;
  // Legacy fallback without explicit partyBalanceEffect
  return isNonCashPaymentMethod(tx.paymentMethod) ? -amt : amt;
}

/**
 * Converts a signed Supplier net balance into non-overlapping pendingBalance / advanceBalance:
 *  - net < 0  => pendingBalance = |net|, advanceBalance = 0 (दिन बाँकी)
 *  - net > 0  => pendingBalance = 0, advanceBalance = net (फिर्ता लिन बाँकी / पेश्की)
 */
export function splitSupplierNet(net: number): {
  pendingBalance: number;
  advanceBalance: number;
} {
  const rounded = Math.round(net * 100) / 100;
  if (rounded < 0) return { pendingBalance: Math.abs(rounded), advanceBalance: 0 };
  if (rounded > 0) return { pendingBalance: 0, advanceBalance: rounded };
  return { pendingBalance: 0, advanceBalance: 0 };
}

/**
 * Atomically deletes a transaction and reverts all linked documents:
 * - BankAccount.currentBalance
 * - Party.pendingBalance
 * - Batch.totalExpense / Batch.totalIncome
 * - Partner.investmentAmount + PartnerContribution (for CAPITAL_INFLOW)
 * - InventoryItem stock/lots + InventoryLog (when created with addToInventory)
 */
export async function deleteTransactionAtomically(
  farmId: string,
  txId: string
): Promise<void> {
  if (!farmId || !txId) throw new Error('Missing farmId or transactionId');

  // Pre-query linked logs & contributions outside the transaction
  const [invLogsSnap, contribByTxSnap] = await Promise.all([
    getDocs(
      query(
        collection(db, 'inventoryLogs'),
        where('farmId', '==', farmId),
        where('transactionId', '==', txId)
      )
    ),
    getDocs(
      query(
        collection(db, 'partnerContributions'),
        where('farmId', '==', farmId),
        where('transactionId', '==', txId)
      )
    ),
  ]);

  const linkedInvLogIds = invLogsSnap.docs.map((d) => d.id);
  const linkedContribIds = new Set<string>(contribByTxSnap.docs.map((d) => d.id));

  await runTransaction(db, async (transaction) => {
    // --- READS ---
    const txRef = doc(db, 'transactions', txId);
    const txSnap = await transaction.get(txRef);
    if (!txSnap.exists()) {
      throw new Error('Transaction does not exist');
    }

    const txData = { id: txSnap.id, ...txSnap.data() } as Transaction & {
      contributionId?: string;
    };
    const amt = Number(txData.amount) || 0;

    let accRef = null;
    let accSnap = null;
    if (txData.accountId && !isNonCashPaymentMethod(txData.paymentMethod)) {
      accRef = doc(db, 'bankAccounts', txData.accountId);
      accSnap = await transaction.get(accRef);
    }

    let partyRef = null;
    let partySnap = null;
    if (txData.partyId && txData.type !== 'CAPITAL_INFLOW') {
      partyRef = doc(db, 'parties', txData.partyId);
      partySnap = await transaction.get(partyRef);
    }

    let batchRef = null;
    let batchSnap = null;
    if (txData.batchId) {
      batchRef = doc(db, 'batches', txData.batchId);
      batchSnap = await transaction.get(batchRef);
    }

    let partnerRef = null;
    let partnerSnap = null;
    if (txData.type === 'CAPITAL_INFLOW' && txData.partyId) {
      partnerRef = doc(db, 'partners', txData.partyId);
      partnerSnap = await transaction.get(partnerRef);
    }

    if (txData.contributionId) {
      linkedContribIds.add(txData.contributionId);
    }
    const contribSnaps = await Promise.all(
      Array.from(linkedContribIds).map((cid) =>
        transaction.get(doc(db, 'partnerContributions', cid))
      )
    );

    const invLogSnaps = await Promise.all(
      linkedInvLogIds.map((lid) => transaction.get(doc(db, 'inventoryLogs', lid)))
    );

    const uniqueInvItemIds = Array.from(
      new Set(
        invLogSnaps
          .filter((s) => s.exists())
          .map((s) => (s.data() as InventoryLog).itemId)
          .filter(Boolean)
      )
    );

    const invItemSnaps = await Promise.all(
      uniqueInvItemIds.map((iid) => transaction.get(doc(db, 'inventory', iid)))
    );
    const invItemMap = new Map<string, { ref: ReturnType<typeof doc>; data: InventoryItem }>();
    invItemSnaps.forEach((snap) => {
      if (snap.exists()) {
        invItemMap.set(snap.id, {
          ref: snap.ref,
          data: snap.data() as InventoryItem,
        });
      }
    });

    // Read any livestockLogs & extra batches referenced by settledLogAllocations
    const allocations = Array.isArray(txData.settledLogAllocations)
      ? txData.settledLogAllocations.filter((a) => a && a.logId && (Number(a.amount) || 0) > 0)
      : [];
    const allocLogSnaps = await Promise.all(
      allocations.map((a) => transaction.get(doc(db, 'livestockLogs', a.logId)))
    );
    const extraBatchIds = Array.from(
      new Set(
        allocations
          .map((a) => a.batchId || '')
          .filter((bid) => bid && bid !== txData.batchId)
      )
    );
    const extraBatchSnaps = await Promise.all(
      extraBatchIds.map((bid) => transaction.get(doc(db, 'batches', bid)))
    );

    // Validate & prepare inventory lot reversals
    const pendingInvUpdates = new Map<
      string,
      {
        ref: ReturnType<typeof doc>;
        updates: Record<string, any>;
      }
    >();

    for (const logSnap of invLogSnaps) {
      if (!logSnap.exists()) continue;
      const log = logSnap.data() as InventoryLog;
      if (log.actionType !== 'ADD') continue;

      const invEntry = invItemMap.get(log.itemId);
      if (!invEntry) continue;

      const itemData = invEntry.data;
      const curStock = Math.max(0, Number(itemData.currentStock) || 0);
      const qty = Math.max(0, Number(log.quantity) || 0);

      if (curStock < qty - 1e-6) {
        throw new Error(
          `Cannot delete transaction: inventory stock for "${itemData.itemName}" (${curStock}) is less than the recorded addition (${qty}).`
        );
      }

      let lots = normalizeItemLots(itemData, log.dateBS);
      if (log.lotId) {
        const targetLot = lots.find((l) => l.id === log.lotId);
        if (targetLot) {
          if (targetLot.remainingQty < qty - 1e-6) {
            throw new Error(
              `Cannot delete transaction: stock from price lot of "${itemData.itemName}" has already been consumed.`
            );
          }
          lots = lots.filter((l) => l.id !== log.lotId);
        }
      }

      const nextStock = Math.max(0, Math.round((curStock - qty) * 10000) / 10000);
      const summary = summarizeLots(lots, nextStock, Number(itemData.unitPrice) || 0);

      const nextAddedStock =
        log.reasonCategory === 'INITIAL'
          ? Number(itemData.addedStock) || 0
          : Math.max(0, (Number(itemData.addedStock) || 0) - qty);

      // Update in-memory copy in case multiple logs reference the same item
      invEntry.data = {
        ...itemData,
        currentStock: lots.length > 0 ? summary.totalQty : nextStock,
        addedStock: nextAddedStock,
        totalStockValue: summary.totalValue,
        unitPrice: summary.weightedAvgPrice,
        lots,
      };

      pendingInvUpdates.set(log.itemId, {
        ref: invEntry.ref,
        updates: {
          currentStock: invEntry.data.currentStock,
          addedStock: nextAddedStock,
          totalStockValue: summary.totalValue,
          unitPrice: summary.weightedAvgPrice,
          lots,
        },
      });
    }

    // --- WRITES ---
    // 1. Revert BankAccount balance
    if (accRef && accSnap && accSnap.exists()) {
      const curBal = Number(accSnap.data().currentBalance ?? accSnap.data().balance ?? 0) || 0;
      const isInflow = txData.type === 'INCOME' || txData.type === 'CAPITAL_INFLOW';
      const revertAmt = isInflow ? -amt : amt;
      transaction.update(accRef, { currentBalance: curBal + revertAmt });
    }

    // 2. Revert Party pendingBalance & advanceBalance
    if (partyRef && partySnap && partySnap.exists()) {
      const pd = partySnap.data();
      const curPending = Number(pd.pendingBalance) || 0;
      const curAdvance = Number(pd.advanceBalance) || 0;
      if (pd.type === 'SUPPLIER') {
        const curNet = curAdvance - curPending;
        const deltaNet = getSupplierNetDelta(txData);
        if (deltaNet !== 0) {
          const { pendingBalance, advanceBalance } = splitSupplierNet(curNet - deltaNet);
          transaction.update(partyRef, { pendingBalance, advanceBalance });
        }
      } else {
        const delta = getTxPartyDelta(txData);
        const advDelta = getTxPartyAdvanceDelta(txData);
        const partyUpdates: Record<string, any> = {};
        if (delta !== 0) {
          partyUpdates.pendingBalance = Math.max(0, curPending - delta);
        }
        if (advDelta !== 0) {
          partyUpdates.advanceBalance = Math.max(0, curAdvance - advDelta);
        }
        if (Object.keys(partyUpdates).length > 0) {
          transaction.update(partyRef, partyUpdates);
        }
      }
    }

    // 3. Revert Batch totalExpense / totalIncome
    if (batchRef && batchSnap && batchSnap.exists()) {
      const batchData = batchSnap.data();
      if (txData.type === 'EXPENSE') {
        const curExp = Number(batchData.totalExpense) || 0;
        transaction.update(batchRef, { totalExpense: Math.max(0, curExp - amt) });
      } else if (txData.type === 'INCOME') {
        const curInc = Number(batchData.totalIncome) || 0;
        transaction.update(batchRef, { totalIncome: Math.max(0, curInc - amt) });
      }
    }

    // 4. Revert Partner investmentAmount & delete linked PartnerContribution
    if (partnerRef && partnerSnap && partnerSnap.exists()) {
      const curInv = Number(partnerSnap.data().investmentAmount) || 0;
      transaction.update(partnerRef, {
        investmentAmount: Math.max(0, curInv - amt),
      });
    }
    contribSnaps.forEach((cSnap) => {
      if (cSnap.exists()) {
        transaction.delete(cSnap.ref);
      }
    });

    // 5. Revert Inventory items & delete linked InventoryLogs
    pendingInvUpdates.forEach(({ ref, updates }) => {
      transaction.update(ref, updates);
    });
    invLogSnaps.forEach((lSnap) => {
      if (lSnap.exists()) {
        transaction.delete(lSnap.ref);
      }
    });

    // 5b. Revert livestockLogs & multi-batch totalIncome from settledLogAllocations
    const extraBatchIncomeRevert = new Map<string, number>();
    allocations.forEach((alloc, idx) => {
      const logSnap = allocLogSnaps[idx];
      const allocAmt = Math.max(0, Number(alloc.amount) || 0);
      if (logSnap && logSnap.exists() && allocAmt > 0) {
        const ld = logSnap.data() as any;
        const total = Math.max(0, Number(ld.amount) || 0);
        const curRec =
          ld.receivedAmount !== undefined
            ? Math.max(0, Number(ld.receivedAmount) || 0)
            : total;
        const nextRec = Math.max(0, curRec - allocAmt);
        const nextRem = Math.max(0, total - nextRec);
        const updates: Record<string, any> = {
          receivedAmount: nextRec,
          remainingAmount: nextRem,
        };
        if (ld.creditOnlyPartyId && !ld.transactionId && !ld.creditTransactionId) {
          updates.creditOnlyAmount = Math.max(0, (Number(ld.creditOnlyAmount) || 0) + allocAmt);
        }
        transaction.update(logSnap.ref, updates);
      }
      if (alloc.batchId && alloc.batchId !== txData.batchId && allocAmt > 0) {
        extraBatchIncomeRevert.set(
          alloc.batchId,
          (extraBatchIncomeRevert.get(alloc.batchId) || 0) + allocAmt
        );
      }
    });
    extraBatchSnaps.forEach((bSnap) => {
      if (!bSnap.exists()) return;
      const revertAmt = extraBatchIncomeRevert.get(bSnap.id) || 0;
      if (revertAmt > 0) {
        const curInc = Number(bSnap.data().totalIncome) || 0;
        transaction.update(bSnap.ref, { totalIncome: Math.max(0, curInc - revertAmt) });
      }
    });

    // 6. Delete transaction document
    transaction.delete(txRef);
  });
}
