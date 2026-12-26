import { Batch, LivestockLog, LivestockSpecies, Party, Transaction } from '../../types';
import { sortTransactionsAsc } from '../../lib/nepaliDateHelper';

export type QuickEventType = 'MORTALITY' | 'ADDITION' | 'SALE';

export interface SpeciesMeta {
  id: LivestockSpecies;
  labelEn: string;
  labelNe: string;
  defaultBatchEn: string;
  defaultBatchNe: string;
  colorClass: string;
}

export interface EffectiveSalePayment {
  totalAmount: number;
  receivedAmount: number;
  remainingAmount: number;
  settledViaKhata: number;
  matchedSettlementTxIds: string[];
}

export interface SalePaymentReconciliation {
  byLogId: Map<string, EffectiveSalePayment>;
  extraBatchIncomeByBatchId: Map<string, number>;
  matchedDirectTxIdByLogId: Map<string, string>;
}

export function getSpeciesList(t: any): SpeciesMeta[] {
  return [
    {
      id: 'CHICKEN',
      labelEn: t.speciesChicken || 'Chicks / Poultry',
      labelNe: 'चल्ला / कुखुरा',
      defaultBatchEn: 'Poultry Batch',
      defaultBatchNe: 'कुखुरा / चल्ला ब्याच',
      colorClass: 'bg-amber-50 text-amber-700 border-amber-200',
    },
    {
      id: 'DUCK',
      labelEn: t.speciesDuck || 'Ducks',
      labelNe: 'हाँस',
      defaultBatchEn: 'Duck Batch',
      defaultBatchNe: 'हाँस ब्याच',
      colorClass: 'bg-sky-50 text-sky-700 border-sky-200',
    },
    {
      id: 'GOAT',
      labelEn: t.speciesGoat || 'Goats',
      labelNe: 'बाख्रा',
      defaultBatchEn: 'Goat Batch',
      defaultBatchNe: 'बाख्रा ब्याच',
      colorClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    },
    {
      id: 'FISH',
      labelEn: t.speciesFish || 'Fish / Fingerlings',
      labelNe: 'माछा / भुरा',
      defaultBatchEn: 'Fish Pond Batch',
      defaultBatchNe: 'माछा पोखरी ब्याच',
      colorClass: 'bg-cyan-50 text-cyan-700 border-cyan-200',
    },
    {
      id: 'PIG',
      labelEn: t.speciesPig || 'Pigs',
      labelNe: 'सुँगुर',
      defaultBatchEn: 'Pig Batch',
      defaultBatchNe: 'सुँगुर ब्याच',
      colorClass: 'bg-rose-50 text-rose-700 border-rose-200',
    },
    {
      id: 'CATTLE',
      labelEn: t.speciesCattle || 'Cattle / Buffalo',
      labelNe: 'गाई / भैंसी',
      defaultBatchEn: 'Cattle Batch',
      defaultBatchNe: 'गाई / भैंसी ब्याच',
      colorClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    },
    {
      id: 'OTHER',
      labelEn: t.speciesOther || 'Other',
      labelNe: 'अन्य',
      defaultBatchEn: 'Livestock Batch',
      defaultBatchNe: 'पशुपन्छी ब्याच',
      colorClass: 'bg-stone-100 text-stone-700 border-stone-200',
    },
  ];
}

export function getSpeciesMeta(
  speciesList: SpeciesMeta[],
  species?: LivestockSpecies
): SpeciesMeta {
  return speciesList.find((s) => s.id === species) || speciesList[speciesList.length - 1];
}

export function getAliveCount(b: Batch): number {
  const initial = Number(b.initialCount) || 0;
  const added = Number(b.addedCount) || 0;
  const dead = Number(b.deadCount) || 0;
  const sold = Number(b.soldCount) || 0;
  return Math.max(0, initial + added - dead - sold);
}

export function getMortalityPercent(b: Batch): string {
  const totalIn = (Number(b.initialCount) || 0) + (Number(b.addedCount) || 0);
  if (totalIn <= 0) return '0.0';
  return (((Number(b.deadCount) || 0) / totalIn) * 100).toFixed(1);
}

function getRawSaleAmounts(log: LivestockLog) {
  const totalAmount = Math.max(0, Number(log.amount) || 0);
  const receivedAmount =
    log.receivedAmount !== undefined
      ? Math.max(0, Math.min(totalAmount, Number(log.receivedAmount) || 0))
      : log.remainingAmount !== undefined
      ? Math.max(0, totalAmount - (Number(log.remainingAmount) || 0))
      : totalAmount;
  const remainingAmount =
    log.remainingAmount !== undefined
      ? Math.max(0, Number(log.remainingAmount) || 0)
      : Math.max(0, totalAmount - receivedAmount);
  return { totalAmount, receivedAmount, remainingAmount };
}

function normalizeText(str?: string): string {
  return (str || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function isKhataSettlementIncomeTx(tx: Transaction): boolean {
  if (tx.type !== 'INCOME' || tx.paymentMethod === 'CREDIT') return false;
  if (tx.partyBalanceEffect === 'REDUCE_DUE') return true;
  if (!tx.batchId) {
    const notes = (tx.notes || '').toLowerCase();
    const cat = (tx.category || '').toLowerCase();
    if (
      notes.includes('भुक्तानी प्राप्त') ||
      notes.includes('payment received') ||
      cat.includes('ग्राहक भुक्तानी') ||
      cat.includes('customer payment') ||
      cat === 'livestock sale'
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Checks whether an unclaimed transaction matches a livestock SALE log that lacks
 * a direct `transactionId` / `creditTransactionId` link (prevents false "Not synced" flags).
 */
export function findMatchingTransactionForSaleLog(
  log: LivestockLog,
  candidateTxs: Transaction[],
  excludedTxIds: Set<string>,
  resolvedPartyName?: string
): Transaction | undefined {
  const raw = getRawSaleAmounts(log);
  if (raw.totalAmount <= 0) return undefined;

  const logPartyId = log.partyId || log.creditOnlyPartyId || '';
  const logName = normalizeText(resolvedPartyName || log.partyName);
  const logDate = normalizeText(log.dateBS);

  return candidateTxs.find((tx) => {
    if (excludedTxIds.has(tx.id)) return false;
    if (tx.type !== 'INCOME') return false;

    const txAmt = Number(tx.amount) || 0;
    const isExactTotal = Math.abs(txAmt - raw.totalAmount) < 0.01;
    const isExactReceived = raw.receivedAmount > 0 && Math.abs(txAmt - raw.receivedAmount) < 0.01;
    if (!isExactTotal && !isExactReceived) return false;

    // Must match party by ID or by normalized name inside notes/category
    const txPartyId = tx.partyId || '';
    const txNotes = normalizeText(tx.notes);
    const txCat = normalizeText(tx.category);
    const txSub = normalizeText(tx.subCategory);

    let partyMatched = false;
    if (logPartyId && txPartyId) {
      partyMatched = logPartyId === txPartyId;
    } else if (logName && logName.length >= 2) {
      // Also allow matching a shorter core word (e.g. "बारुणयन्त्र") only if exact full name or first word (>=4 chars) appears
      const firstWord = logName.split(' ')[0];
      partyMatched =
        txNotes.includes(logName) ||
        txCat.includes(logName) ||
        txSub.includes(logName) ||
        (firstWord.length >= 4 && txNotes.includes(firstWord));
    }

    if (!partyMatched) return false;

    // Require strong context: same batch, same date, or non-batched livestock/payment income
    const sameBatch = Boolean(tx.batchId && tx.batchId === log.batchId);
    const sameDate = Boolean(logDate && normalizeText(tx.dateBS) === logDate);
    const unbatchedSaleOrReceipt = !tx.batchId;

    return sameBatch || sameDate || unbatchedSaleOrReceipt;
  });
}

/**
 * Computes effective received/remaining amounts for every livestock SALE log,
 * including:
 * 1) Explicit `settledLogAllocations` recorded by PartyKhataModal settlements
 * 2) Legacy unallocated buyer Khata receipt INCOME transactions (FIFO oldest unpaid linked sale first)
 * 3) Direct 1-to-1 matching of unclaimed INCOME transactions against logs whose `transactionId` is missing/stale
 */
export function computeSalePaymentReconciliation(
  allLogs: LivestockLog[],
  allTransactions: Transaction[],
  parties?: Party[]
): SalePaymentReconciliation {
  const byLogId = new Map<string, EffectiveSalePayment>();
  const extraBatchIncomeByBatchId = new Map<string, number>();
  const matchedDirectTxIdByLogId = new Map<string, string>();
  const partyNameById = new Map<string, string>();
  (parties || []).forEach((p) => {
    if (p.id && p.name) partyNameById.set(p.id, p.name);
  });

  const existingTxIds = new Set(allTransactions.map((tx) => tx.id));
  const directlyLinkedTxIds = new Set<string>();
  const explicitByLogId = new Map<string, { amount: number; txIds: string[] }>();
  const explicitlyAllocatedTxIds = new Set<string>();

  allLogs.forEach((l) => {
    if (l.transactionId && existingTxIds.has(l.transactionId)) directlyLinkedTxIds.add(l.transactionId);
    if (l.creditTransactionId && existingTxIds.has(l.creditTransactionId)) directlyLinkedTxIds.add(l.creditTransactionId);
  });

  // Track explicit allocations recorded on transactions
  allTransactions.forEach((tx) => {
    if (
      tx.type !== 'INCOME' ||
      tx.paymentMethod === 'CREDIT' ||
      !Array.isArray(tx.settledLogAllocations) ||
      tx.settledLogAllocations.length === 0
    ) {
      return;
    }
    explicitlyAllocatedTxIds.add(tx.id);
    tx.settledLogAllocations.forEach((alloc) => {
      const amt = Math.max(0, Number(alloc.amount) || 0);
      if (amt <= 0) return;
      if (alloc.logId) {
        const cur = explicitByLogId.get(alloc.logId) || { amount: 0, txIds: [] };
        cur.amount += amt;
        if (!cur.txIds.includes(tx.id)) cur.txIds.push(tx.id);
        explicitByLogId.set(alloc.logId, cur);
      }
      if (alloc.batchId && tx.batchId !== alloc.batchId) {
        extraBatchIncomeByBatchId.set(
          alloc.batchId,
          (extraBatchIncomeByBatchId.get(alloc.batchId) || 0) + amt
        );
      }
    });
  });

  // Initialize base entries for all sale logs
  const unpaidLinkedByParty = new Map<string, LivestockLog[]>();
  const unlinkedSaleLogs: LivestockLog[] = [];

  allLogs.forEach((log) => {
    if (log.eventType !== 'SALE') return;
    const raw = getRawSaleAmounts(log);
    const explicitInfo = explicitByLogId.get(log.id);
    byLogId.set(log.id, {
      totalAmount: raw.totalAmount,
      receivedAmount: raw.receivedAmount,
      remainingAmount: raw.remainingAmount,
      settledViaKhata: explicitInfo ? explicitInfo.amount : 0,
      matchedSettlementTxIds: explicitInfo ? [...explicitInfo.txIds] : [],
    });

    const hasLiveDirectLink = Boolean(
      (log.transactionId && existingTxIds.has(log.transactionId)) ||
      (log.creditTransactionId && existingTxIds.has(log.creditTransactionId))
    );
    const isLinked = hasLiveDirectLink || Boolean(log.creditOnlyPartyId);
    const buyerId = log.partyId || log.creditOnlyPartyId || '';

    if (isLinked && buyerId && raw.remainingAmount > 0) {
      const list = unpaidLinkedByParty.get(buyerId) || [];
      list.push(log);
      unpaidLinkedByParty.set(buyerId, list);
    }

    if (!hasLiveDirectLink && !(explicitInfo && explicitInfo.txIds.length > 0)) {
      unlinkedSaleLogs.push(log);
    }
  });

  // Pass 1: Build legacy unallocated Khata receipt pool per buyer & apply FIFO to unpaid linked sales
  const consumedLegacyTxIds = new Set<string>();
  const legacyPoolByParty = new Map<string, Transaction[]>();
  allTransactions.forEach((tx) => {
    if (!tx.partyId) return;
    if (directlyLinkedTxIds.has(tx.id) || explicitlyAllocatedTxIds.has(tx.id)) return;
    if (!isKhataSettlementIncomeTx(tx)) return;
    const pool = legacyPoolByParty.get(tx.partyId) || [];
    pool.push(tx);
    legacyPoolByParty.set(tx.partyId, pool);
  });

  legacyPoolByParty.forEach((pool, partyId) => {
    const unpaidLogs = unpaidLinkedByParty.get(partyId);
    if (!unpaidLogs || unpaidLogs.length === 0) return;

    pool.sort(sortTransactionsAsc);
    unpaidLogs.sort(sortTransactionsAsc);

    let logIdx = 0;
    for (const tx of pool) {
      let available = Math.max(0, Number(tx.amount) || 0);
      let usedAny = false;
      while (available > 0 && logIdx < unpaidLogs.length) {
        const targetLog = unpaidLogs[logIdx];
        const entry = byLogId.get(targetLog.id);
        if (!entry || entry.remainingAmount <= 0) {
          logIdx++;
          continue;
        }
        const apply = Math.min(entry.remainingAmount, available);
        entry.receivedAmount = Math.min(entry.totalAmount, entry.receivedAmount + apply);
        entry.remainingAmount = Math.max(0, entry.totalAmount - entry.receivedAmount);
        entry.settledViaKhata += apply;
        if (!entry.matchedSettlementTxIds.includes(tx.id)) {
          entry.matchedSettlementTxIds.push(tx.id);
        }
        if (targetLog.batchId && tx.batchId !== targetLog.batchId) {
          extraBatchIncomeByBatchId.set(
            targetLog.batchId,
            (extraBatchIncomeByBatchId.get(targetLog.batchId) || 0) + apply
          );
        }
        available -= apply;
        usedAny = true;
        if (entry.remainingAmount <= 0) {
          logIdx++;
        }
      }
      if (usedAny) consumedLegacyTxIds.add(tx.id);
    }
  });

  // Pass 2: Match remaining unclaimed INCOME transactions 1-to-1 with unlinked SALE logs
  // (e.g., when a sale like "बारुणयन्त्र कर्मचारी" was recorded directly in Transactions or Party Khata)
  const claimedForDirectMatch = new Set<string>([
    ...directlyLinkedTxIds,
    ...explicitlyAllocatedTxIds,
    ...consumedLegacyTxIds,
  ]);
  const sortedUnlinked = [...unlinkedSaleLogs].sort(sortTransactionsAsc);
  const sortedTxs = [...allTransactions].sort(sortTransactionsAsc);

  for (const log of sortedUnlinked) {
    const resolvedName = (log.partyId && partyNameById.get(log.partyId)) || log.partyName;
    const match = findMatchingTransactionForSaleLog(log, sortedTxs, claimedForDirectMatch, resolvedName);
    if (!match) continue;
    claimedForDirectMatch.add(match.id);
    matchedDirectTxIdByLogId.set(log.id, match.id);

    if (match.paymentMethod !== 'CREDIT' && log.batchId && match.batchId !== log.batchId) {
      extraBatchIncomeByBatchId.set(
        log.batchId,
        (extraBatchIncomeByBatchId.get(log.batchId) || 0) + (Number(match.amount) || 0)
      );
    }
  }

  return { byLogId, extraBatchIncomeByBatchId, matchedDirectTxIdByLogId };
}

export function getBatchFinancials(
  b: Batch,
  transactions: Transaction[],
  reconciliation?: SalePaymentReconciliation,
  allLogs?: LivestockLog[]
) {
  const linkedTxs = transactions.filter((tx) => tx.batchId === b.id);
  const txExpense = linkedTxs
    .filter((tx) => tx.type === 'EXPENSE' && tx.paymentMethod !== 'CREDIT')
    .reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0);
  const directPaidIncome = linkedTxs
    .filter((tx) => tx.type === 'INCOME' && tx.paymentMethod !== 'CREDIT')
    .reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0);
  const extraSettledIncome = reconciliation?.extraBatchIncomeByBatchId.get(b.id) || 0;
  const paidIncome = directPaidIncome + extraSettledIncome;

  let creditIncome = 0;
  if (reconciliation && allLogs) {
    const batchSaleLogs = allLogs.filter((l) => l.batchId === b.id && l.eventType === 'SALE');
    const logCreditTxIds = new Set<string>();
    let logRemainingDue = 0;
    batchSaleLogs.forEach((l) => {
      if (l.creditTransactionId) logCreditTxIds.add(l.creditTransactionId);
      if (l.transactionId) logCreditTxIds.add(l.transactionId);
      const isLinked = Boolean(l.transactionId || l.creditTransactionId || l.creditOnlyPartyId);
      if (isLinked) {
        const eff = reconciliation.byLogId.get(l.id);
        logRemainingDue += eff ? eff.remainingAmount : getRawSaleAmounts(l).remainingAmount;
      }
    });
    const standaloneCreditTxs = linkedTxs
      .filter((tx) => tx.type === 'INCOME' && tx.paymentMethod === 'CREDIT' && !logCreditTxIds.has(tx.id))
      .reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0);
    creditIncome = logRemainingDue + standaloneCreditTxs;
  } else {
    creditIncome = linkedTxs
      .filter((tx) => tx.type === 'INCOME' && tx.paymentMethod === 'CREDIT')
      .reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0);
  }

  const hasIncomeTx =
    linkedTxs.some((tx) => tx.type === 'INCOME') || extraSettledIncome > 0;

  const hasPurchaseTx = linkedTxs.some(
    (tx) =>
      tx.type === 'EXPENSE' &&
      (tx.notes?.includes('[Batch Purchase]') || tx.category === 'Livestock Purchase')
  );

  const totalExpense = hasPurchaseTx
    ? txExpense
    : (Number(b.purchaseTotalCost) || Number(b.totalExpense) || 0) + txExpense;

  const totalIncome = hasIncomeTx ? paidIncome : 0;

  return {
    totalExpense,
    totalIncome,
    paidIncome,
    creditIncome,
    netProfit: totalIncome - totalExpense,
    linkedTxs,
  };
}
