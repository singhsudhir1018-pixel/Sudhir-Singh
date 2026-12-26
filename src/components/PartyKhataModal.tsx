import React, { useState, useEffect } from 'react';
import {
  X,
  CheckCircle2,
  CreditCard,
  Printer,
  SlidersHorizontal
} from 'lucide-react';
import { Party, Transaction, BankAccount, SettledLogAllocation, LivestockLog } from '../types';
import { useAppStore } from '../store';
import { translations } from '../lib/translations';
import { collection, query, where, onSnapshot, runTransaction, doc, updateDoc, getDocs } from 'firebase/firestore';
import { db } from '../lib/firebase';
import NepaliDate from 'nepali-datetime';
import { sortTransactionsDesc, sortTransactionsAsc } from '../lib/nepaliDateHelper';
import { useFormatters } from '../hooks/useFormatters';
import {
  getTxPartyDelta,
  getTxPartyAdvanceDelta,
  getSupplierNetDelta,
  splitSupplierNet,
  isNonCashPaymentMethod,
  deleteTransactionAtomically,
} from '../lib/firestoreAtomic';
import PartyKhataSettlementForm, { PartySettleMode } from './parties/PartyKhataSettlementForm';
import PartyKhataEditTxForm, { KhataTxEffect } from './parties/PartyKhataEditTxForm';
import PartyKhataReconcilePanel from './parties/PartyKhataReconcilePanel';
import PartyKhataLedgerTable from './parties/PartyKhataLedgerTable';

interface Props {
  party: Party | null;
  isOpen: boolean;
  onClose: () => void;
}

export default function PartyKhataModal({ party, isOpen, onClose }: Props) {
  const { farmId, language } = useAppStore();
  const t = translations[language];
  const { formatDate, formatCurrency } = useFormatters();

  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [unlinkedTxs, setUnlinkedTxs] = useState<Transaction[]>([]);
  const [unlinkedCreditLogDue, setUnlinkedCreditLogDue] = useState(0);
  const [accounts, setAccounts] = useState<BankAccount[]>([]);
  const [loading, setLoading] = useState(true);

  // Active Panel State: 'NONE' | 'SETTLE' | 'RECONCILE'
  const [activePanel, setActivePanel] = useState<'NONE' | 'SETTLE' | 'RECONCILE'>('NONE');
  const [settleMode, setSettleMode] = useState<PartySettleMode>('STANDARD');
  const [reconcileTab, setReconcileTab] = useState<'ADJUST' | 'LINK'>('ADJUST');

  // Settlement Form State
  const [settleAmount, setSettleAmount] = useState('');
  const [settleDateBS, setSettleDateBS] = useState(new NepaliDate().format('YYYY MMMM DD'));
  const [settleAccountId, setSettleAccountId] = useState('');
  const [settlePaymentMethod, setSettlePaymentMethod] = useState('CASH');
  const [settleCategory, setSettleCategory] = useState('');
  const [settleSubCategory, setSettleSubCategory] = useState('');
  const [settleNotes, setSettleNotes] = useState('');

  // Reconcile / Direct Balance Adjustment State
  const [adjustedBalance, setAdjustedBalance] = useState('0');
  const [linkSearch, setLinkSearch] = useState('');

  // Edit & Delete Transaction State inside Khata
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [editAmount, setEditAmount] = useState('');
  const [editDateBS, setEditDateBS] = useState('');
  const [editCategory, setEditCategory] = useState('');
  const [editSubCategory, setEditSubCategory] = useState('');
  const [editPaymentMethod, setEditPaymentMethod] = useState('CASH');
  const [editPartyEffect, setEditPartyEffect] = useState<KhataTxEffect>('REDUCE_DUE');
  const [editAccountId, setEditAccountId] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [deleteTargetTx, setDeleteTargetTx] = useState<Transaction | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!party || !farmId || !isOpen) return;

    setLoading(true);
    setSubmitError(null);
    setSuccessMsg(null);
    setAdjustedBalance('0');
    setUnlinkedCreditLogDue(0);

    // Fetch all farm transactions so we get both linked and unlinked candidate transactions
    const qTx = query(
      collection(db, 'transactions'),
      where('farmId', '==', farmId)
    );

    const unsubTx = onSnapshot(
      qTx,
      (snap) => {
        const linked: Transaction[] = [];
        const unlinked: Transaction[] = [];
        snap.forEach((d) => {
          const tx = { id: d.id, ...d.data() } as Transaction;
          if (tx.partyId === party.id) {
            linked.push(tx);
          } else if (!tx.partyId && tx.type !== 'CAPITAL_INFLOW') {
            unlinked.push(tx);
          }
        });
        linked.sort(sortTransactionsDesc);
        unlinked.sort(sortTransactionsDesc);
        setTransactions(linked);
        setUnlinkedTxs(unlinked);
        setLoading(false);
      },
      (err) => {
        console.warn('Error fetching party transactions:', err);
        setLoading(false);
      }
    );

    // Fetch cash & bank accounts for settlement
    const qAcc = query(
      collection(db, 'bankAccounts'),
      where('farmId', '==', farmId)
    );

    const unsubAcc = onSnapshot(qAcc, (snap) => {
      const aList: BankAccount[] = [];
      snap.forEach((d) => {
        const acc = { id: d.id, ...d.data() } as BankAccount;
        if (acc.status !== 'INACTIVE') aList.push(acc);
      });
      setAccounts(aList);
      setSettleAccountId((prevId) => {
        if (prevId && aList.some((a) => a.id === prevId)) return prevId;
        const defaultAcc = aList.find((a) => a.type === 'CASH') || aList[0];
        if (defaultAcc) {
          setSettlePaymentMethod(defaultAcc.type || 'CASH');
          return defaultAcc.id;
        }
        return '';
      });
    });

    // Fetch unlinked credit-only livestock logs so expected balance stays accurate
    const unsubLogs = onSnapshot(
      query(collection(db, 'livestockLogs'), where('farmId', '==', farmId)),
      (snap) => {
        let extraDue = 0;
        snap.forEach((d) => {
          const data = d.data() as any;
          if (
            data.creditOnlyPartyId === party.id &&
            !data.transactionId &&
            !data.creditTransactionId
          ) {
            extraDue += Math.max(0, Number(data.creditOnlyAmount) || 0);
          }
        });
        setUnlinkedCreditLogDue(extraDue);
      }
    );

    return () => {
      unsubTx();
      unsubAcc();
      unsubLogs();
    };
  }, [party?.id, farmId, isOpen]);

  if (!isOpen || !party) return null;

  const isBuyer = party.type === 'BUYER';
  const pendingBal = Number(party.pendingBalance) || 0;
  const advanceBal = !isBuyer ? Math.max(0, Number(party.advanceBalance) || 0) : 0;

  const totalCreditAdded = transactions
    .filter((tx) =>
      isBuyer
        ? getTxPartyDelta(tx) > 0
        : tx.partyBalanceEffect === 'ADD_DUE' ||
          (!tx.partyBalanceEffect && tx.paymentMethod === 'CREDIT') ||
          tx.paymentMethod === 'ADVANCE' ||
          (tx.type === 'EXPENSE' && tx.partyBalanceEffect === 'SUPPLIER_ADVANCE_SETTLE')
    )
    .reduce((sum, tx) => sum + Math.max(0, Number(tx.amount) || 0), 0);
  const directCashOutOfLedger = transactions
    .filter(
      (tx) =>
        !isNonCashPaymentMethod(tx.paymentMethod) &&
        tx.type === (isBuyer ? 'INCOME' : 'EXPENSE') &&
        tx.partyBalanceEffect === 'NONE'
    )
    .reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0);
  const totalSettledPaid = transactions
    .filter(
      (tx) =>
        !isNonCashPaymentMethod(tx.paymentMethod) &&
        tx.type === (isBuyer ? 'INCOME' : 'EXPENSE') &&
        tx.partyBalanceEffect !== 'NONE' &&
        (isBuyer
          ? tx.partyBalanceEffect !== 'SUPPLIER_ADVANCE_ADD' &&
            tx.partyBalanceEffect !== 'SUPPLIER_ADVANCE_SETTLE'
          : tx.partyBalanceEffect !== 'SUPPLIER_ADVANCE_SETTLE')
    )
    .reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0);

  // Compute Khata status text & style (never display misleading negative Advance status)
  const getStatusInfo = () => {
    if (isBuyer) {
      if (pendingBal > 0) {
        return {
          label: language === 'ne' ? 'लिन बाँकी' : "You'll Get",
          badgeText: `${language === 'ne' ? 'लिन बाँकी' : "You'll Get"}: ${formatCurrency(pendingBal)}`,
          cardClass: 'bg-emerald-50 border-emerald-200',
          valueClass: 'text-emerald-700',
          labelClass: 'text-emerald-800',
        };
      }
      return {
        label: language === 'ne' ? 'खाता स्थिति' : 'Status',
        badgeText: language === 'ne' ? 'हिसाब चुक्ता' : 'Settled',
        cardClass: 'bg-stone-50 border-stone-200',
        valueClass: 'text-stone-700',
        labelClass: 'text-stone-500',
      };
    } else {
      if (pendingBal > 0) {
        return {
          label: language === 'ne' ? 'दिन बाँकी' : "You'll Give",
          badgeText: `${language === 'ne' ? 'दिन बाँकी' : "You'll Give"}: ${formatCurrency(pendingBal)}`,
          cardClass: 'bg-rose-50 border-rose-200',
          valueClass: 'text-rose-700',
          labelClass: 'text-rose-800',
        };
      }
      return {
        label: language === 'ne' ? 'खाता स्थिति' : 'Status',
        badgeText: language === 'ne' ? 'हिसाब चुक्ता' : 'Settled',
        cardClass: 'bg-stone-50 border-stone-200',
        valueClass: 'text-stone-700',
        labelClass: 'text-stone-500',
      };
    }
  };

  const statusInfo = getStatusInfo();

  const getDisplayCategory = (tx: Transaction) => {
    const sub = (tx.subCategory || '').trim();
    const cat = (tx.category || '').trim();
    const isPartySettlementOrNamed =
      sub.toLowerCase() === 'khata settlement' ||
      sub.toLowerCase() === party.name.toLowerCase() ||
      (!sub && cat.toLowerCase().includes('khata settlement'));

    if (isPartySettlementOrNamed) {
      if (party.balanceSubCategory || party.balanceCategory) {
        return party.balanceSubCategory || party.balanceCategory || '';
      }
      const cleanCat = cat.replace(/\s*\/\s*Khata Settlement/gi, '').trim();
      if (cleanCat) return cleanCat;
    }
    return sub || cat;
  };

  const getDisplayNotes = (tx: Transaction) => {
    const raw = (tx.notes || '').trim();
    const isGenericLegacy =
      raw === 'Payment received from party' || raw === 'Payment made to supplier';
    if (party.balanceReason) {
      if (!raw || isGenericLegacy) {
        return party.balanceReason;
      }
      if (!raw.toLowerCase().includes(party.balanceReason.toLowerCase())) {
        return `${raw} • ${party.balanceReason}`;
      }
    }
    return raw;
  };

  const handleSettleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amountNum = parseFloat(settleAmount);
    if (!amountNum || amountNum <= 0) {
      setSubmitError(language === 'ne' ? 'कृपया मान्य रकम प्रविष्ट गर्नुहोस्' : 'Please enter a valid amount');
      return;
    }

    if (!farmId || !party) return;

    setIsSubmitting(true);
    setSubmitError(null);
    setSuccessMsg(null);

    try {
      // Pre-query unpaid linked livestock sale logs for this buyer so settlement updates batch sale history FIFO
      let candidateUnpaidLogs: LivestockLog[] = [];
      if (isBuyer) {
        const logsSnap = await getDocs(
          query(collection(db, 'livestockLogs'), where('farmId', '==', farmId))
        );
        logsSnap.forEach((d) => {
          const data = { id: d.id, ...d.data() } as LivestockLog;
          if (data.eventType !== 'SALE') return;
          const buyerId = data.partyId || data.creditOnlyPartyId || '';
          if (buyerId !== party.id) return;
          const isLinked = Boolean(data.transactionId || data.creditTransactionId || data.creditOnlyPartyId);
          if (!isLinked) return;
          const total = Math.max(0, Number(data.amount) || 0);
          const rec =
            data.receivedAmount !== undefined
              ? Math.max(0, Math.min(total, Number(data.receivedAmount) || 0))
              : data.remainingAmount !== undefined
              ? Math.max(0, total - (Number(data.remainingAmount) || 0))
              : total;
          const rem =
            data.remainingAmount !== undefined
              ? Math.max(0, Number(data.remainingAmount) || 0)
              : Math.max(0, total - rec);
          if (rem > 0) {
            candidateUnpaidLogs.push(data);
          }
        });
        candidateUnpaidLogs.sort(sortTransactionsAsc);
      }

      const candidateBatchIds = Array.from(
        new Set(candidateUnpaidLogs.map((l) => l.batchId).filter(Boolean))
      );

      await runTransaction(db, async (t) => {
        // --- READS ---
        const partyRef = doc(db, 'parties', party.id);
        const partyDoc = await t.get(partyRef);
        if (!partyDoc.exists()) {
          throw new Error('Party does not exist');
        }

        const effectiveMethod: 'CASH' | 'BANK' | 'WALLET' =
          settlePaymentMethod === 'BANK' || settlePaymentMethod === 'WALLET'
            ? settlePaymentMethod
            : 'CASH';

        const activeAccounts = accounts.filter((a) => a.status !== 'INACTIVE');
        const matchedAccount =
          (settleAccountId
            ? activeAccounts.find((a) => a.id === settleAccountId && a.type === effectiveMethod)
            : null) ||
          activeAccounts.find((a) => a.type === effectiveMethod) ||
          null;

        let resolvedAccountId = matchedAccount?.id || '';
        let accRef = resolvedAccountId ? doc(db, 'bankAccounts', resolvedAccountId) : null;
        let accDoc = accRef ? await t.get(accRef) : null;

        const logSnaps = await Promise.all(
          candidateUnpaidLogs.map((l) => t.get(doc(db, 'livestockLogs', l.id)))
        );
        const batchSnaps = await Promise.all(
          candidateBatchIds.map((bid) => t.get(doc(db, 'batches', bid)))
        );
        const batchSnapMap = new Map(batchSnaps.map((s) => [s.id, s]));

        const currentPending = Number(partyDoc.data().pendingBalance) || 0;
        const currentAdvance = Number(partyDoc.data().advanceBalance) || 0;
        const isGiveAdvance = !isBuyer && settleMode === 'GIVE_ADVANCE';
        const isReceiveRefund = !isBuyer && settleMode === 'RECEIVE_REFUND';
        const isUseAdvance = !isBuyer && settleMode === 'USE_ADVANCE';
        const isAddBill = !isBuyer && settleMode === 'ADD_BILL';
        const isNonCashSettle = isUseAdvance || isAddBill;
        const isCashInflow = isBuyer || isReceiveRefund;

        let newPending = currentPending;
        let newAdvance = currentAdvance;
        let partyEffect: KhataTxEffect;

        if (!isBuyer) {
          // Unified signed Supplier math: negative = we owe supplier, positive = supplier owes us
          const curNet = currentAdvance - currentPending;
          let netDelta = 0;
          if (isAddBill) {
            netDelta = -amountNum;
            partyEffect = 'ADD_DUE';
          } else if (isUseAdvance) {
            netDelta = -amountNum;
            partyEffect = 'SUPPLIER_ADVANCE_SETTLE';
          } else if (isReceiveRefund) {
            netDelta = -amountNum;
            partyEffect = 'SUPPLIER_ADVANCE_SETTLE';
          } else if (isGiveAdvance) {
            netDelta = amountNum;
            partyEffect = 'SUPPLIER_ADVANCE_ADD';
          } else {
            // STANDARD Supplier payment: clears payable first, any overpayment automatically becomes advance/refund due!
            netDelta = amountNum;
            partyEffect = 'REDUCE_DUE';
          }
          const split = splitSupplierNet(curNet + netDelta);
          newPending = split.pendingBalance;
          newAdvance = split.advanceBalance;
        } else {
          const shouldReduceDue = currentPending > 0;
          newPending = shouldReduceDue ? Math.max(0, currentPending - amountNum) : currentPending;
          partyEffect = shouldReduceDue ? 'REDUCE_DUE' : 'NONE';
        }

        // Allocate payment FIFO across unpaid livestock sale logs (Buyers only)
        const allocations: SettledLogAllocation[] = [];
        const logUpdates: Array<{ ref: ReturnType<typeof doc>; updates: Record<string, any> }> = [];
        const batchIncomeDelta = new Map<string, number>();

        if (isBuyer && logSnaps.length > 0) {
          let remainingToApply = amountNum;
          for (const snap of logSnaps) {
            if (remainingToApply <= 0) break;
            if (!snap.exists()) continue;
            const ld = snap.data() as LivestockLog;
            const total = Math.max(0, Number(ld.amount) || 0);
            const curRec =
              ld.receivedAmount !== undefined
                ? Math.max(0, Math.min(total, Number(ld.receivedAmount) || 0))
                : ld.remainingAmount !== undefined
                ? Math.max(0, total - (Number(ld.remainingAmount) || 0))
                : total;
            const curRem =
              ld.remainingAmount !== undefined
                ? Math.max(0, Number(ld.remainingAmount) || 0)
                : Math.max(0, total - curRec);
            if (curRem <= 0) continue;

            const apply = Math.min(curRem, remainingToApply);
            const nextRec = Math.min(total, curRec + apply);
            const nextRem = Math.max(0, total - nextRec);

            const updates: Record<string, any> = {
              receivedAmount: nextRec,
              remainingAmount: nextRem,
            };
            if (ld.creditOnlyPartyId && !ld.transactionId && !ld.creditTransactionId) {
              updates.creditOnlyAmount = Math.max(0, (Number(ld.creditOnlyAmount) || 0) - apply);
            }
            logUpdates.push({ ref: snap.ref, updates });

            allocations.push({
              logId: snap.id,
              batchId: ld.batchId || '',
              amount: apply,
            });
            if (ld.batchId) {
              batchIncomeDelta.set(ld.batchId, (batchIncomeDelta.get(ld.batchId) || 0) + apply);
            }
            remainingToApply -= apply;
          }
        }

        const uniqueAllocBatchIds = Array.from(
          new Set(allocations.map((a) => a.batchId).filter((bid): bid is string => Boolean(bid)))
        );
        const resolvedBatchId = uniqueAllocBatchIds.length === 1 ? uniqueAllocBatchIds[0] : '';

        const txType = isCashInflow ? 'INCOME' : 'EXPENSE';
        const fallbackCategory = isAddBill
          ? language === 'ne' ? 'उधारो खरिद (चल्ला/दाना)' : 'Credit Purchase'
          : isUseAdvance
          ? language === 'ne' ? 'दाना/सामान खरिद (पेश्कीबाट)' : 'Purchase from Advance'
          : isGiveAdvance
          ? language === 'ne' ? 'आपूर्तिकर्ता पेश्की' : 'Supplier Advance'
          : isReceiveRefund
          ? language === 'ne' ? 'आपूर्तिकर्ता फिर्ता प्राप्त' : 'Supplier Refund Received'
          : isBuyer
          ? language === 'ne' ? 'ग्राहक भुक्तानी प्राप्त' : 'Customer Payment Received'
          : language === 'ne' ? 'आपूर्तिकर्ता भुक्तानी' : 'Supplier Bill Payment';
        const resolvedCategory =
          settleCategory.trim() ||
          (isGiveAdvance || isReceiveRefund || isUseAdvance || isAddBill
            ? fallbackCategory
            : party.balanceCategory || fallbackCategory);
        const resolvedSubCategory =
          isGiveAdvance || isReceiveRefund || isUseAdvance || isAddBill
            ? settleSubCategory.trim()
            : settleSubCategory.trim() || party.balanceSubCategory || '';
        const resolvedNotes =
          settleNotes.trim() ||
          (isAddBill
            ? language === 'ne'
              ? `${party.name} बाट उधारो खरिद`
              : `Credit purchase from ${party.name}`
            : isUseAdvance
            ? language === 'ne'
              ? `${party.name} बाट पेश्की रकमबाट सामान प्राप्त`
              : `Goods received from ${party.name} against advance`
            : isGiveAdvance
            ? language === 'ne'
              ? `${party.name} लाई पेश्की / अग्रिम भुक्तानी`
              : `Advance paid to ${party.name}`
            : isReceiveRefund
            ? language === 'ne'
              ? `${party.name} बाट बाँकी/पेश्की फिर्ता प्राप्त`
              : `Refund received from ${party.name}`
            : party.balanceReason ||
              (isBuyer
                ? language === 'ne'
                  ? `${party.name} बाट भुक्तानी प्राप्त`
                  : `Payment received from ${party.name}`
                : language === 'ne'
                ? `${party.name} लाई भुक्तानी`
                : `Payment made to ${party.name}`));

        const resolvedPaymentMethod = isAddBill
          ? 'CREDIT'
          : isUseAdvance
          ? 'ADVANCE'
          : effectiveMethod;

        // --- WRITES ---
        if (!isBuyer) {
          t.update(partyRef, {
            pendingBalance: newPending,
            advanceBalance: newAdvance,
          });
        } else {
          t.update(partyRef, { pendingBalance: newPending });
        }

        if (!isNonCashSettle) {
          if (!resolvedAccountId) {
            accRef = doc(collection(db, 'bankAccounts'));
            t.set(accRef, {
              farmId,
              name: effectiveMethod === 'CASH' ? 'Cash' : effectiveMethod === 'BANK' ? 'Bank' : 'Wallet',
              type: effectiveMethod,
              accountNumber: '',
              bankName: '',
              initialBalance: 0,
              currentBalance: isCashInflow ? amountNum : -amountNum,
              status: 'ACTIVE',
              createdAt: Date.now(),
            });
            resolvedAccountId = accRef.id;
          } else if (accRef && accDoc && accDoc.exists()) {
            const curAccBal = Number(accDoc.data().currentBalance) || 0;
            const newAccBal = isCashInflow
              ? curAccBal + amountNum
              : curAccBal - amountNum;
            t.update(accRef, { currentBalance: newAccBal });
          }
        }

        logUpdates.forEach(({ ref, updates }) => {
          t.update(ref, updates);
        });

        batchIncomeDelta.forEach((incAdd, bid) => {
          const bSnap = batchSnapMap.get(bid);
          if (bSnap && bSnap.exists() && incAdd > 0) {
            const curInc = Number(bSnap.data().totalIncome) || 0;
            t.update(bSnap.ref, { totalIncome: Math.max(0, curInc + incAdd) });
          }
        });

        const newTxRef = doc(collection(db, 'transactions'));
        t.set(newTxRef, {
          farmId,
          type: txType,
          amount: amountNum,
          category: resolvedCategory,
          subCategory: resolvedSubCategory,
          partyId: party.id,
          ...(resolvedBatchId ? { batchId: resolvedBatchId } : {}),
          accountId: isNonCashSettle ? null : resolvedAccountId,
          paymentMethod: resolvedPaymentMethod,
          dateBS: settleDateBS,
          notes: resolvedNotes,
          partyBalanceEffect: partyEffect,
          ...(allocations.length > 0 ? { settledLogAllocations: allocations } : {}),
          createdAt: Date.now(),
          createdBy: 'user',
        });
      });

      const savedMode = settleMode;
      setSettleAmount('');
      setSettleCategory('');
      setSettleSubCategory('');
      setSettleNotes('');
      setActivePanel('NONE');
      setSettleMode('STANDARD');
      setSuccessMsg(
        savedMode === 'ADD_BILL'
          ? language === 'ne'
            ? 'उधारो खरिद बिल सफलतापूर्वक दर्ता गरियो।'
            : 'Credit purchase bill recorded.'
          : savedMode === 'USE_ADVANCE'
          ? language === 'ne'
            ? 'पेश्कीबाट सामान प्राप्त दर्ता गरियो (नगद/बैंक नघटाई)।'
            : 'Purchase recorded against supplier advance (no cash/bank deducted).'
          : savedMode === 'GIVE_ADVANCE'
          ? language === 'ne'
            ? 'आपूर्तिकर्तालाई पेश्की सफलतापूर्वक दर्ता गरियो।'
            : 'Supplier advance recorded under Refund Due / Advance.'
          : savedMode === 'RECEIVE_REFUND'
          ? language === 'ne'
            ? 'आपूर्तिकर्ताबाट फिर्ता रकम प्राप्त भई नगद/बैंकमा जोडियो।'
            : 'Supplier refund received recorded in Cash/Bank.'
          : isBuyer
          ? language === 'ne'
            ? 'भुक्तानी प्राप्त दर्ता भई कारोबार र कुल आम्दानीमा जोडियो।'
            : 'Payment received recorded in Transactions & Total Income.'
          : language === 'ne'
          ? 'भुक्तानी दर्ता गरियो र बाँकी हिसाब अद्यावधिक भयो।'
          : 'Payment recorded and supplier balance updated.'
      );
    } catch (err: any) {
      console.error('Settlement transaction error:', err);
      setSubmitError(err.message || 'Failed to complete transaction');
    } finally {
      setIsSubmitting(false);
    }
  };

  const startEditTx = (tx: Transaction) => {
    setActivePanel('NONE');
    setSubmitError(null);
    setSuccessMsg(null);
    setEditingTx(tx);
    setEditAmount(String(tx.amount || ''));
    setEditDateBS(tx.dateBS || new NepaliDate().format('YYYY MMMM DD'));
    const rawSub = (tx.subCategory || '').trim();
    const rawCat = (tx.category || '').trim();
    const isLegacyOrNamed =
      rawSub.toLowerCase() === 'khata settlement' ||
      rawSub.toLowerCase() === party.name.toLowerCase() ||
      (!rawSub && rawCat.toLowerCase().includes('khata settlement'));
    setEditCategory(
      isLegacyOrNamed
        ? (party.balanceCategory || rawCat.replace(/\s*\/\s*Khata Settlement/gi, '').trim())
        : rawCat
    );
    setEditSubCategory(
      isLegacyOrNamed ? (party.balanceSubCategory || '') : rawSub
    );
    const txMethod = tx.paymentMethod || 'CASH';
    setEditPaymentMethod(txMethod);
    if (txMethod === 'CREDIT') {
      setEditPartyEffect('ADD_DUE');
    } else if (
      tx.partyBalanceEffect === 'SUPPLIER_ADVANCE_ADD' ||
      tx.partyBalanceEffect === 'SUPPLIER_ADVANCE_SETTLE' ||
      tx.partyBalanceEffect === 'NONE' ||
      tx.partyBalanceEffect === 'ADD_DUE' ||
      tx.partyBalanceEffect === 'REDUCE_DUE'
    ) {
      setEditPartyEffect(tx.partyBalanceEffect);
    } else {
      setEditPartyEffect('REDUCE_DUE');
    }
    setEditAccountId(tx.accountId || accounts[0]?.id || '');
    setEditNotes(tx.notes || party.balanceReason || '');
  };

  const handleSaveEditTx = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTx || !party) return;
    const newAmt = parseFloat(editAmount);
    if (!newAmt || newAmt <= 0) {
      setSubmitError(language === 'ne' ? 'कृपया मान्य रकम प्रविष्ट गर्नुहोस्' : 'Please enter a valid amount');
      return;
    }

    setIsSubmitting(true);
    setSubmitError(null);
    setSuccessMsg(null);

    try {
      await runTransaction(db, async (t) => {
        const txRef = doc(db, 'transactions', editingTx.id);
        const txSnap = await t.get(txRef);
        if (!txSnap.exists()) throw new Error('Transaction not found');
        const oldTx = { id: txSnap.id, ...txSnap.data() } as Transaction;

        const partyRef = doc(db, 'parties', party.id);
        const partySnap = await t.get(partyRef);
        if (!partySnap.exists()) throw new Error('Party not found');

        const batchRef = oldTx.batchId ? doc(db, 'batches', oldTx.batchId) : null;
        const batchSnap = batchRef ? await t.get(batchRef) : null;

        const oldAccId = oldTx.accountId && !isNonCashPaymentMethod(oldTx.paymentMethod) ? oldTx.accountId : '';
        const newAccId = !isNonCashPaymentMethod(editPaymentMethod) ? editAccountId : '';

        const oldAccRef = oldAccId ? doc(db, 'bankAccounts', oldAccId) : null;
        const oldAccSnap = oldAccRef ? await t.get(oldAccRef) : null;

        let newAccRef = null;
        let newAccSnap = null;
        if (newAccId) {
          if (newAccId === oldAccId) {
            newAccRef = oldAccRef;
            newAccSnap = oldAccSnap;
          } else {
            newAccRef = doc(db, 'bankAccounts', newAccId);
            newAccSnap = await t.get(newAccRef);
          }
        }

        const isInflow = oldTx.type === 'INCOME' || oldTx.type === 'CAPITAL_INFLOW';
        const oldAmt = Number(oldTx.amount) || 0;
        const revertAccAmt = isInflow ? -oldAmt : oldAmt;
        const applyAccAmt = isInflow ? newAmt : -newAmt;

        if (oldAccRef && oldAccSnap && oldAccSnap.exists()) {
          if (newAccRef && oldAccId === newAccId) {
            const cur = Number(oldAccSnap.data().currentBalance) || 0;
            t.update(oldAccRef, { currentBalance: cur + revertAccAmt + applyAccAmt });
          } else {
            const cur = Number(oldAccSnap.data().currentBalance) || 0;
            t.update(oldAccRef, { currentBalance: cur + revertAccAmt });
            if (newAccRef && newAccSnap && newAccSnap.exists()) {
              const curNew = Number(newAccSnap.data().currentBalance) || 0;
              t.update(newAccRef, { currentBalance: curNew + applyAccAmt });
            }
          }
        } else if (newAccRef && newAccSnap && newAccSnap.exists()) {
          const curNew = Number(newAccSnap.data().currentBalance) || 0;
          t.update(newAccRef, { currentBalance: curNew + applyAccAmt });
        }

        if (batchRef && batchSnap && batchSnap.exists()) {
          const bd = batchSnap.data();
          const diff = newAmt - oldAmt;
          if (oldTx.type === 'EXPENSE') {
            t.update(batchRef, { totalExpense: Math.max(0, (Number(bd.totalExpense) || 0) + diff) });
          } else if (oldTx.type === 'INCOME') {
            t.update(batchRef, { totalIncome: Math.max(0, (Number(bd.totalIncome) || 0) + diff) });
          }
        }

        const newEffect: KhataTxEffect =
          editPaymentMethod === 'CREDIT'
            ? 'ADD_DUE'
            : editPaymentMethod === 'ADVANCE' && oldTx.type === 'EXPENSE' && !isBuyer
            ? 'SUPPLIER_ADVANCE_SETTLE'
            : editPartyEffect === 'SUPPLIER_ADVANCE_ADD' && oldTx.type === 'EXPENSE' && !isBuyer
            ? 'SUPPLIER_ADVANCE_ADD'
            : editPartyEffect === 'SUPPLIER_ADVANCE_SETTLE' && oldTx.type === 'INCOME' && !isBuyer
            ? 'SUPPLIER_ADVANCE_SETTLE'
            : editPartyEffect === 'NONE'
            ? 'NONE'
            : 'REDUCE_DUE';

        const pd = partySnap.data();
        const curPending = Number(pd.pendingBalance) || 0;
        const curAdvance = Number(pd.advanceBalance) || 0;
        if (!isBuyer) {
          const oldNetDelta = getSupplierNetDelta(oldTx);
          const newNetDelta = getSupplierNetDelta({
            amount: newAmt,
            paymentMethod: editPaymentMethod,
            partyBalanceEffect: newEffect,
          });
          if (oldNetDelta !== newNetDelta) {
            const curNet = curAdvance - curPending;
            const split = splitSupplierNet(curNet - oldNetDelta + newNetDelta);
            t.update(partyRef, {
              pendingBalance: split.pendingBalance,
              advanceBalance: split.advanceBalance,
            });
          }
        } else {
          const oldDelta = getTxPartyDelta(oldTx);
          const newDelta = getTxPartyDelta({
            amount: newAmt,
            paymentMethod: editPaymentMethod,
            partyBalanceEffect: newEffect,
          });
          const oldAdvDelta = getTxPartyAdvanceDelta(oldTx);
          const newAdvDelta = getTxPartyAdvanceDelta({
            amount: newAmt,
            partyBalanceEffect: newEffect,
          });
          const partyUpdates: Record<string, any> = {};
          if (oldDelta !== newDelta) {
            partyUpdates.pendingBalance = Math.max(0, curPending - oldDelta + newDelta);
          }
          if (oldAdvDelta !== newAdvDelta) {
            partyUpdates.advanceBalance = Math.max(0, curAdvance - oldAdvDelta + newAdvDelta);
          }
          if (Object.keys(partyUpdates).length > 0) {
            t.update(partyRef, partyUpdates);
          }
        }

        t.update(txRef, {
          amount: newAmt,
          dateBS: editDateBS,
          category: editCategory.trim() || oldTx.category,
          subCategory: editSubCategory.trim(),
          paymentMethod: editPaymentMethod,
          accountId: isNonCashPaymentMethod(editPaymentMethod) ? null : (newAccId || null),
          notes: editNotes.trim(),
          partyBalanceEffect: newEffect,
        });
      });

      setEditingTx(null);
      setSuccessMsg(language === 'ne' ? 'कारोबार सफलतापूर्वक अद्यावधिक गरियो।' : 'Transaction updated successfully.');
    } catch (err: any) {
      console.error('Failed to edit transaction:', err);
      setSubmitError(err.message || 'Failed to update transaction');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmDeleteTx = async () => {
    if (!deleteTargetTx || !party || !farmId) return;
    setIsSubmitting(true);
    setSubmitError(null);
    setSuccessMsg(null);

    try {
      await deleteTransactionAtomically(farmId, deleteTargetTx.id);
      setDeleteTargetTx(null);
      setSuccessMsg(language === 'ne' ? 'कारोबार सफलतापूर्वक मेटाइयो र बाँकी हिसाब सच्याइयो।' : 'Transaction deleted and party balance updated.');
    } catch (err: any) {
      console.error('Failed to delete transaction:', err);
      setSubmitError(err.message || 'Failed to delete transaction');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Offset overlapping Supplier payable (pendingBalance) against Supplier advanceBalance
  const handleOffsetSupplierAdvance = async () => {
    if (!party || isBuyer) return;
    setIsSubmitting(true);
    setSubmitError(null);
    setSuccessMsg(null);
    try {
      await runTransaction(db, async (t) => {
        const partyRef = doc(db, 'parties', party.id);
        const pSnap = await t.get(partyRef);
        if (!pSnap.exists()) throw new Error('Party not found');
        const pd = pSnap.data();
        const curPending = Math.max(0, Number(pd.pendingBalance) || 0);
        const curAdvance = Math.max(0, Number(pd.advanceBalance) || 0);
        const offsetAmt = Math.min(curPending, curAdvance);
        if (offsetAmt <= 0) return;
        t.update(partyRef, {
          pendingBalance: Math.max(0, curPending - offsetAmt),
          advanceBalance: Math.max(0, curAdvance - offsetAmt),
        });
      });
      setSuccessMsg(
        language === 'ne'
          ? 'पेश्की रकम र दिन बाँकी हिसाब आपसमा मिलान गरियो।'
          : 'Advance offset against pending supplier balance.'
      );
    } catch (err: any) {
      setSubmitError(err?.message || 'Failed to offset advance');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Quick 1-tap action to apply a Direct Cash (NONE) entry toward reducing pending due
  const handleQuickApplyToDue = async (tx: Transaction) => {
    if (!party || !tx.id) return;
    setIsSubmitting(true);
    setSubmitError(null);
    setSuccessMsg(null);
    try {
      await runTransaction(db, async (t) => {
        const txRef = doc(db, 'transactions', tx.id);
        const partyRef = doc(db, 'parties', party.id);
        const [txSnap, pSnap] = await Promise.all([t.get(txRef), t.get(partyRef)]);
        if (!txSnap.exists() || !pSnap.exists()) throw new Error('Record not found');
        const td = txSnap.data() as Transaction;
        if (td.partyBalanceEffect !== 'NONE' || isNonCashPaymentMethod(td.paymentMethod)) return;
        const amt = Math.max(0, Number(td.amount) || 0);
        t.update(txRef, { partyBalanceEffect: 'REDUCE_DUE' });
        if (!isBuyer) {
          const curPending = Math.max(0, Number(pSnap.data().pendingBalance) || 0);
          const curAdvance = Math.max(0, Number(pSnap.data().advanceBalance) || 0);
          const split = splitSupplierNet((curAdvance - curPending) + amt);
          t.update(partyRef, {
            pendingBalance: split.pendingBalance,
            advanceBalance: split.advanceBalance,
          });
        } else {
          const curPending = Math.max(0, Number(pSnap.data().pendingBalance) || 0);
          t.update(partyRef, { pendingBalance: Math.max(0, curPending - amt) });
        }
      });
      setSuccessMsg(
        language === 'ne'
          ? 'यो भुक्तानी उधारो बाँकी घटाउन जोडियो र खाता सच्याइयो।'
          : 'Entry applied to reduce due and Khata balance updated.'
      );
    } catch (err: any) {
      setSubmitError(err?.message || 'Failed to update entry');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Mark as Paid / Adjust Pending (and optionally Supplier Advance) directly WITHOUT duplicating an expense/income
  const handleDirectBalanceAdjust = async (targetPending: number, targetAdvance?: number) => {
    if (!party) return;
    setIsSubmitting(true);
    setSubmitError(null);
    setSuccessMsg(null);
    try {
      const updates: Record<string, any> = {
        pendingBalance: Math.max(0, Number(targetPending) || 0),
      };
      if (!isBuyer && targetAdvance !== undefined) {
        updates.advanceBalance = Math.max(0, Number(targetAdvance) || 0);
      }
      await updateDoc(doc(db, 'parties', party.id), updates);
      setActivePanel('NONE');
      setSuccessMsg(
        language === 'ne'
          ? 'अन्तिम हिसाब सफलतापूर्वक मिलान गरियो (दोहोरो आम्दानी/खर्च नजोडी)।'
          : 'Final balance updated without creating duplicate entries.'
      );
    } catch (err: any) {
      console.error('Failed to adjust balance:', err);
      setSubmitError(err.message || 'Failed to update balance');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Link an existing unlinked transaction from Transactions to this party and deduct from pendingBalance
  const handleLinkExistingTx = async (tx: Transaction) => {
    if (!party) return;
    setIsSubmitting(true);
    setSubmitError(null);
    setSuccessMsg(null);

    try {
      await runTransaction(db, async (t) => {
        const partyRef = doc(db, 'parties', party.id);
        const partySnap = await t.get(partyRef);
        const txRef = doc(db, 'transactions', tx.id);
        const txSnap = await t.get(txRef);

        if (!partySnap.exists() || !txSnap.exists()) {
          throw new Error('Record not found');
        }
        if (txSnap.data().partyId) {
          throw new Error('Transaction is already linked to a party');
        }

        const currentPending = Number(partySnap.data().pendingBalance) || 0;
        const amt = Number(txSnap.data().amount) || 0;
        const effect = txSnap.data().paymentMethod === 'CREDIT' ? 'ADD_DUE' : 'REDUCE_DUE';
        const newPending = effect === 'ADD_DUE' ? currentPending + amt : currentPending - amt;

        t.update(partyRef, { pendingBalance: newPending });
        t.update(txRef, {
          partyId: party.id,
          partyBalanceEffect: effect,
        });
      });

      setActivePanel('NONE');
      setSuccessMsg(
        language === 'ne'
          ? 'कारोबार पार्टीसँग सफलतापूर्वक जोडियो र बाँकी रकम घटाइयो।'
          : 'Transaction linked to party and pending balance updated.'
      );
    } catch (err: any) {
      console.error('Failed to link transaction:', err);
      setSubmitError(err.message || 'Failed to link transaction');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Candidate unlinked transactions (same expected direction first: EXPENSE for Supplier, INCOME for Buyer)
  const expectedType = isBuyer ? 'INCOME' : 'EXPENSE';
  const candidateUnlinked = unlinkedTxs
    .filter((tx) => tx.type === expectedType && tx.paymentMethod !== 'CREDIT')
    .filter((tx) => {
      if (!linkSearch.trim()) return true;
      const q = linkSearch.toLowerCase();
      return (
        (tx.category || '').toLowerCase().includes(q) ||
        (tx.subCategory || '').toLowerCase().includes(q) ||
        (tx.notes || '').toLowerCase().includes(q) ||
        String(tx.amount).includes(q) ||
        (tx.dateBS || '').toLowerCase().includes(q)
      );
    })
    .sort((a, b) => {
      // Prioritize exact balance match or party name mention in notes
      const aMatch = (a.amount === Math.abs(pendingBal) ? 2 : 0) + (a.notes?.toLowerCase().includes(party.name.toLowerCase()) ? 1 : 0);
      const bMatch = (b.amount === Math.abs(pendingBal) ? 2 : 0) + (b.notes?.toLowerCase().includes(party.name.toLowerCase()) ? 1 : 0);
      if (bMatch !== aMatch) return bMatch - aMatch;
      return sortTransactionsDesc(a, b);
    });

  // Compute unified reconciliation state (prevents stacking two competing banners)
  const expectedSupplierSplit = !isBuyer
    ? splitSupplierNet(
        -(Number(party.initialBalance) || 0) +
          transactions.reduce((sum, tx) => sum + getSupplierNetDelta(tx), 0)
      )
    : null;
  const txDeltaSum = transactions.reduce((sum, tx) => sum + getTxPartyDelta(tx), 0);
  const expectedPending = isBuyer
    ? Math.max(0, (Number(party.initialBalance) || 0) + txDeltaSum + unlinkedCreditLogDue)
    : expectedSupplierSplit!.pendingBalance;
  const expectedAdvance = isBuyer ? 0 : expectedSupplierSplit!.advanceBalance;
  const displayPending = Math.max(0, pendingBal);
  const hasDualSupplierBal = !isBuyer && pendingBal > 0 && advanceBal > 0;
  const hasLedgerMismatch =
    !loading &&
    (Math.abs(displayPending - expectedPending) > 0.01 ||
      (!isBuyer && Math.abs(advanceBal - expectedAdvance) > 0.01));
  const netSupplierDue = Math.max(0, pendingBal - advanceBal);
  const netSupplierRefund = Math.max(0, advanceBal - pendingBal);

  return (
    <div className="fixed inset-0 bg-stone-900/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 z-50 animate-in fade-in duration-200">
      <div className="bg-white rounded-none sm:rounded-3xl w-full max-w-3xl h-[100dvh] sm:h-auto sm:max-h-[92dvh] flex flex-col shadow-2xl sm:border border-stone-200 overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3.5 sm:p-5 bg-stone-50/90 border-b border-stone-200 flex items-start justify-between gap-2 shrink-0">
          <div className="flex items-start space-x-3 min-w-0">
            <div className={`w-10 h-10 sm:w-12 sm:h-12 rounded-2xl flex items-center justify-center font-bold text-base sm:text-lg text-white shadow-xs shrink-0 ${
              isBuyer ? 'bg-gradient-to-br from-emerald-600 to-teal-700' : 'bg-gradient-to-br from-rose-600 to-red-700'
            }`}>
              {party.name.charAt(0)}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <h3 className="text-base sm:text-xl font-extrabold text-stone-900 truncate max-w-full">{party.name}</h3>
                {party.partyCode && (
                  <span className="px-1.5 py-0.5 text-[10px] sm:text-[11px] font-mono font-bold rounded-md bg-stone-200/80 text-stone-800 border border-stone-300 shrink-0">
                    {party.partyCode}
                  </span>
                )}
                <span className={`px-2 py-0.5 text-[10px] sm:text-xs font-bold rounded-full shrink-0 ${
                  isBuyer ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                }`}>
                  {isBuyer ? t.buyers : t.suppliers}
                </span>
              </div>
              <p className="text-[11px] sm:text-xs text-stone-500 mt-0.5 truncate">
                {party.phone || ''} {party.address ? `${party.phone ? '• ' : ''}${party.address}` : ''} {party.panVat ? `• PAN: ${party.panVat}` : ''}
              </p>
            </div>
          </div>
          <div className="flex items-center space-x-1 shrink-0 print:hidden">
            <button
              onClick={() => window.print()}
              className="hidden sm:inline-flex p-2 text-stone-400 hover:text-stone-700 hover:bg-stone-200/50 rounded-xl transition-colors"
              title="Print Khata"
            >
              <Printer size={18} />
            </button>
            <button
              onClick={onClose}
              className="p-2 text-stone-500 hover:text-stone-800 bg-stone-200/50 sm:bg-transparent hover:bg-stone-200/70 rounded-xl transition-colors"
              aria-label="Close"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto min-h-0 overscroll-contain">
        {/* Summary Strip & Clean Actions */}
        <div className="p-3.5 sm:p-5 bg-white border-b border-stone-200 space-y-3">
          <div className={`grid gap-2 sm:gap-3 ${!isBuyer && pendingBal > 0 && advanceBal > 0 ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'}`}>
            <div className="p-2.5 sm:p-3 rounded-xl bg-stone-50 border border-stone-200">
              <div className="text-[10px] sm:text-[11px] font-medium text-stone-500 leading-tight">
                {isBuyer
                  ? language === 'ne' ? 'उधारो बिल' : 'Credit Bills'
                  : language === 'ne' ? 'कुल बिल / खरिद' : 'Total Bills'}
              </div>
              <div className="text-sm sm:text-lg font-bold text-stone-900 tabular-nums mt-0.5">
                {formatCurrency((Number(party.initialBalance) || 0) + totalCreditAdded + unlinkedCreditLogDue)}
              </div>
            </div>
            <div className="p-2.5 sm:p-3 rounded-xl bg-stone-50 border border-stone-200">
              <div className="text-[10px] sm:text-[11px] font-medium text-stone-500 leading-tight">
                {isBuyer
                  ? language === 'ne' ? 'बाँकीमा प्राप्त' : 'Paid to Due'
                  : language === 'ne' ? 'जम्मा तिरेको' : 'Total Paid'}
              </div>
              <div className="text-sm sm:text-lg font-bold text-stone-900 tabular-nums mt-0.5">
                {formatCurrency(totalSettledPaid)}
              </div>
              {directCashOutOfLedger > 0 && (
                <div className="text-[10px] text-stone-500 tabular-nums mt-0.5 leading-tight">
                  {language === 'ne'
                    ? `सीधा नगद: ${formatCurrency(directCashOutOfLedger)}`
                    : `Direct cash: ${formatCurrency(directCashOutOfLedger)}`}
                </div>
              )}
            </div>
            {!isBuyer && advanceBal > 0 && pendingBal <= 0 ? (
              <div className="p-2.5 sm:p-3 rounded-xl border bg-sky-50 border-sky-200">
                <div className="text-[10px] sm:text-[11px] font-semibold text-sky-800 leading-tight">
                  {language === 'ne' ? 'फिर्ता लिन बाँकी' : 'Refund Due / Advance'}
                </div>
                <div className="text-sm sm:text-lg font-extrabold tabular-nums mt-0.5 text-sky-700">
                  {formatCurrency(advanceBal)}
                </div>
              </div>
            ) : (
              <>
                <div className={`p-2.5 sm:p-3 rounded-xl border ${statusInfo.cardClass}`}>
                  <div className={`text-[10px] sm:text-[11px] font-semibold leading-tight ${statusInfo.labelClass}`}>
                    {statusInfo.label}
                  </div>
                  <div className={`text-sm sm:text-lg font-extrabold tabular-nums mt-0.5 ${statusInfo.valueClass}`}>
                    {pendingBal <= 0
                      ? language === 'ne' ? 'चुक्ता' : 'Settled'
                      : formatCurrency(pendingBal)}
                  </div>
                </div>
                {!isBuyer && advanceBal > 0 && (
                  <div className="p-2.5 sm:p-3 rounded-xl border bg-sky-50 border-sky-200">
                    <div className="text-[10px] sm:text-[11px] font-semibold text-sky-800 leading-tight">
                      {language === 'ne' ? 'फिर्ता लिन बाँकी / पेश्की' : 'Refund Due / Advance'}
                    </div>
                    <div className="text-sm sm:text-lg font-extrabold tabular-nums mt-0.5 text-sky-700">
                      {formatCurrency(advanceBal)}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          <div className={`grid gap-2 sm:flex sm:flex-wrap sm:items-center ${!isBuyer ? 'grid-cols-2' : 'grid-cols-2'}`}>
            <button
              type="button"
              onClick={() => {
                setSubmitError(null);
                setSuccessMsg(null);
                setEditingTx(null);
                if (activePanel === 'SETTLE' && settleMode === 'STANDARD') {
                  setActivePanel('NONE');
                } else {
                  setSettleMode('STANDARD');
                  setActivePanel('SETTLE');
                  setSettleAmount(pendingBal > 0 ? String(pendingBal) : '');
                  setSettleCategory(party.balanceCategory || '');
                  setSettleSubCategory(party.balanceSubCategory || '');
                }
              }}
              className={`flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2.5 sm:py-2 font-semibold rounded-xl transition-colors text-xs sm:text-sm ${
                activePanel === 'SETTLE' && settleMode === 'STANDARD'
                  ? 'bg-stone-800 text-white'
                  : isBuyer
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  : 'bg-rose-600 hover:bg-rose-700 text-white'
              }`}
            >
              <CreditCard size={15} className="shrink-0" />
              <span className="truncate">
                {activePanel === 'SETTLE' && settleMode === 'STANDARD'
                  ? language === 'ne' ? 'बन्द गर्नुहोस्' : 'Close Form'
                  : isBuyer
                  ? language === 'ne' ? '+ रकम प्राप्त' : '+ Receipt'
                  : language === 'ne' ? '+ भुक्तानी दर्ता' : '+ Payment'}
              </span>
            </button>

            {!isBuyer && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setSubmitError(null);
                    setSuccessMsg(null);
                    setEditingTx(null);
                    if (activePanel === 'SETTLE' && settleMode === 'ADD_BILL') {
                      setActivePanel('NONE');
                    } else {
                      setSettleMode('ADD_BILL');
                      setActivePanel('SETTLE');
                      setSettleAmount('');
                      setSettleCategory('');
                      setSettleSubCategory('');
                    }
                  }}
                  className={`flex items-center justify-center gap-1.5 px-3 py-2.5 sm:py-2 font-semibold rounded-xl border transition-colors text-xs sm:text-sm ${
                    activePanel === 'SETTLE' && settleMode === 'ADD_BILL'
                      ? 'bg-amber-600 text-white border-amber-600'
                      : 'bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-300'
                  }`}
                >
                  <span className="truncate">
                    {activePanel === 'SETTLE' && settleMode === 'ADD_BILL'
                      ? language === 'ne' ? 'बन्द गर्नुहोस्' : 'Close'
                      : language === 'ne' ? '+ उधारो बिल' : '+ Credit Bill'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setSubmitError(null);
                    setSuccessMsg(null);
                    setEditingTx(null);
                    if (activePanel === 'SETTLE' && settleMode === 'USE_ADVANCE') {
                      setActivePanel('NONE');
                    } else {
                      setSettleMode('USE_ADVANCE');
                      setActivePanel('SETTLE');
                      setSettleAmount('');
                      setSettleCategory('');
                      setSettleSubCategory('');
                    }
                  }}
                  className={`flex items-center justify-center gap-1.5 px-3 py-2.5 sm:py-2 font-semibold rounded-xl border transition-colors text-xs sm:text-sm ${
                    activePanel === 'SETTLE' && settleMode === 'USE_ADVANCE'
                      ? 'bg-indigo-700 text-white border-indigo-700'
                      : 'bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border-indigo-200'
                  }`}
                >
                  <span className="truncate">
                    {activePanel === 'SETTLE' && settleMode === 'USE_ADVANCE'
                      ? language === 'ne' ? 'बन्द गर्नुहोस्' : 'Close'
                      : language === 'ne' ? '+ पेश्कीबाट खरिद' : '+ Use Advance'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setSubmitError(null);
                    setSuccessMsg(null);
                    setEditingTx(null);
                    if (activePanel === 'SETTLE' && settleMode === 'GIVE_ADVANCE') {
                      setActivePanel('NONE');
                    } else {
                      setSettleMode('GIVE_ADVANCE');
                      setActivePanel('SETTLE');
                      setSettleAmount('');
                      setSettleCategory('');
                      setSettleSubCategory('');
                    }
                  }}
                  className={`flex items-center justify-center gap-1.5 px-3 py-2.5 sm:py-2 font-semibold rounded-xl border transition-colors text-xs sm:text-sm ${
                    activePanel === 'SETTLE' && settleMode === 'GIVE_ADVANCE'
                      ? 'bg-sky-700 text-white border-sky-700'
                      : 'bg-sky-50 hover:bg-sky-100 text-sky-800 border-sky-200'
                  }`}
                >
                  <span className="truncate">
                    {activePanel === 'SETTLE' && settleMode === 'GIVE_ADVANCE'
                      ? language === 'ne' ? 'बन्द गर्नुहोस्' : 'Close'
                      : language === 'ne' ? '+ पेश्की दिनुहोस्' : '+ Advance'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setSubmitError(null);
                    setSuccessMsg(null);
                    setEditingTx(null);
                    if (activePanel === 'SETTLE' && settleMode === 'RECEIVE_REFUND') {
                      setActivePanel('NONE');
                    } else {
                      setSettleMode('RECEIVE_REFUND');
                      setActivePanel('SETTLE');
                      setSettleAmount(advanceBal > 0 ? String(advanceBal) : '');
                      setSettleCategory('');
                      setSettleSubCategory('');
                    }
                  }}
                  className={`flex items-center justify-center gap-1.5 px-3 py-2.5 sm:py-2 font-semibold rounded-xl border transition-colors text-xs sm:text-sm ${
                    activePanel === 'SETTLE' && settleMode === 'RECEIVE_REFUND'
                      ? 'bg-emerald-700 text-white border-emerald-700'
                      : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-200'
                  }`}
                >
                  <span className="truncate">
                    {activePanel === 'SETTLE' && settleMode === 'RECEIVE_REFUND'
                      ? language === 'ne' ? 'बन्द गर्नुहोस्' : 'Close'
                      : language === 'ne' ? '+ फिर्ता प्राप्त' : '+ Refund'}
                  </span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => {
                setSubmitError(null);
                setSuccessMsg(null);
                setEditingTx(null);
                setAdjustedBalance(String(Math.max(0, pendingBal)));
                setActivePanel((prev) => (prev === 'RECONCILE' ? 'NONE' : 'RECONCILE'));
              }}
              className={`flex items-center justify-center gap-1.5 px-3 py-2.5 sm:py-2 font-semibold rounded-xl border transition-colors text-xs sm:text-sm ${
                activePanel === 'RECONCILE'
                  ? 'bg-amber-500 text-stone-950 border-amber-500'
                  : 'bg-white hover:bg-stone-50 text-stone-700 border-stone-200'
              }`}
            >
              <SlidersHorizontal size={14} className="shrink-0" />
              <span className="truncate">
                {language === 'ne' ? 'हिसाब मिलान' : 'Reconcile'}
              </span>
            </button>
          </div>
        </div>

        {/* Success Notice */}
        {successMsg && (
          <div className="mx-3.5 sm:mx-5 mt-3 p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium rounded-xl flex items-center justify-between gap-2">
            <span className="flex items-center space-x-2">
              <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
              <span>{successMsg}</span>
            </span>
            <button onClick={() => setSuccessMsg(null)} className="text-emerald-600 font-bold px-1">✕</button>
          </div>
        )}

        {/* SINGLE UNIFIED RECONCILIATION NOTICE (never two competing banners) */}
        {(hasDualSupplierBal || hasLedgerMismatch) && (
          <div
            className={`mx-3.5 sm:mx-5 mt-3 p-3.5 rounded-xl border text-xs space-y-2.5 ${
              hasDualSupplierBal
                ? 'bg-sky-50/90 border-sky-200 text-sky-950'
                : 'bg-amber-50 border-amber-300 text-amber-950'
            }`}
          >
            {hasDualSupplierBal ? (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="leading-relaxed">
                  <strong>
                    {language === 'ne' ? 'आपसी मिलान आवश्यक:' : 'Offset available:'}
                  </strong>{' '}
                  {language === 'ne'
                    ? `दिन बाँकी (${formatCurrency(pendingBal)}) र फिर्ता लिन बाँकी (${formatCurrency(advanceBal)}) दुवै छ। आपसमा मिलान गर्दा शुद्ध ${
                        netSupplierDue > 0
                          ? `दिन बाँकी ${formatCurrency(netSupplierDue)}`
                          : netSupplierRefund > 0
                          ? `फिर्ता लिन बाँकी ${formatCurrency(netSupplierRefund)}`
                          : 'हिसाब चुक्ता (Rs. 0)'
                      } हुन्छ।`
                    : `Payable (${formatCurrency(pendingBal)}) and Refund (${formatCurrency(advanceBal)}) overlap. Offsetting yields net ${
                        netSupplierDue > 0
                          ? `Payable ${formatCurrency(netSupplierDue)}`
                          : netSupplierRefund > 0
                          ? `Refund ${formatCurrency(netSupplierRefund)}`
                          : 'Settled (Rs. 0)'
                      }.`}
                </div>
                <div className="flex flex-wrap gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={handleOffsetSupplierAdvance}
                    className="px-3 py-2 sm:py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-bold disabled:opacity-50"
                  >
                    {language === 'ne' ? 'आपसमा मिलान' : 'Offset Net'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingTx(null);
                      setReconcileTab('ADJUST');
                      setActivePanel('RECONCILE');
                    }}
                    className="px-3 py-2 sm:py-1.5 rounded-lg bg-white border border-sky-300 text-sky-900 font-bold hover:bg-sky-100"
                  >
                    {language === 'ne' ? 'सही रकम सेट गर्नुहोस्' : 'Set Exact'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="leading-relaxed">
                  <strong>
                    {language === 'ne'
                      ? 'बाँकी रकम र कारोबार विवरण फरक छ:'
                      : 'Stored balance differs from ledger:'}
                  </strong>{' '}
                  <span>
                    {expectedAdvance > 0
                      ? language === 'ne'
                        ? `कारोबार इतिहास अनुसार फिर्ता लिन बाँकी: ${formatCurrency(expectedAdvance)} हुनुपर्छ।`
                        : `Expected Refund Due from ledger: ${formatCurrency(expectedAdvance)}.`
                      : expectedPending > 0
                      ? language === 'ne'
                        ? `कारोबार इतिहास अनुसार दिन बाँकी: ${formatCurrency(expectedPending)} हुनुपर्छ।`
                        : `Expected Payable from ledger: ${formatCurrency(expectedPending)}.`
                      : language === 'ne'
                      ? 'कारोबार इतिहास अनुसार हिसाब चुक्ता (Rs. 0) हुनुपर्छ।'
                      : 'Expected status from ledger: Settled (Rs. 0).'}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => handleDirectBalanceAdjust(expectedPending, isBuyer ? undefined : expectedAdvance)}
                  className="shrink-0 px-3 py-2 sm:py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold transition-colors disabled:opacity-50"
                >
                  {expectedAdvance > 0
                    ? language === 'ne'
                      ? `फिर्ता बाँकी ${formatCurrency(expectedAdvance)} मा मिलान`
                      : `Sync Refund ${formatCurrency(expectedAdvance)}`
                    : language === 'ne'
                    ? `${formatCurrency(expectedPending)} मा मिलान`
                    : `Sync to ${formatCurrency(expectedPending)}`}
                </button>
              </div>
            )}

            {hasDualSupplierBal && hasLedgerMismatch && (
              <div className="pt-2 border-t border-sky-200/80 flex flex-wrap items-center justify-between gap-2 text-[11px] text-sky-900">
                <span>
                  {expectedAdvance > 0
                    ? language === 'ne'
                      ? `नोट: कारोबार इतिहास अनुसार फिर्ता लिन बाँकी ${formatCurrency(expectedAdvance)} देखिन्छ।`
                      : `Note: Ledger suggests Refund Due ${formatCurrency(expectedAdvance)}.`
                    : language === 'ne'
                    ? `नोट: कारोबार इतिहास अनुसार दिन बाँकी ${formatCurrency(expectedPending)} देखिन्छ।`
                    : `Note: Ledger suggests Payable ${formatCurrency(expectedPending)}.`}
                </span>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => handleDirectBalanceAdjust(expectedPending, isBuyer ? undefined : expectedAdvance)}
                  className="font-bold underline hover:text-sky-700 disabled:opacity-50"
                >
                  {expectedAdvance > 0
                    ? language === 'ne'
                      ? `${formatCurrency(expectedAdvance)} मा सिंक`
                      : `Sync to ${formatCurrency(expectedAdvance)}`
                    : language === 'ne'
                    ? `${formatCurrency(expectedPending)} मा सिंक`
                    : `Sync to ${formatCurrency(expectedPending)}`}
                </button>
              </div>
            )}
          </div>
        )}

        {/* PANEL 1: NEW SETTLEMENT FORM */}
        {activePanel === 'SETTLE' && (
          <PartyKhataSettlementForm
            isBuyer={isBuyer}
            settleMode={settleMode}
            pendingBal={pendingBal}
            advanceBal={advanceBal}
            settleAmount={settleAmount}
            setSettleAmount={setSettleAmount}
            settleDateBS={settleDateBS}
            setSettleDateBS={setSettleDateBS}
            settleAccountId={settleAccountId}
            setSettleAccountId={setSettleAccountId}
            settlePaymentMethod={settlePaymentMethod}
            setSettlePaymentMethod={setSettlePaymentMethod}
            settleCategory={settleCategory}
            setSettleCategory={setSettleCategory}
            settleSubCategory={settleSubCategory}
            setSettleSubCategory={setSettleSubCategory}
            settleNotes={settleNotes}
            setSettleNotes={setSettleNotes}
            accounts={accounts}
            isSubmitting={isSubmitting}
            submitError={submitError}
            onSubmit={handleSettleSubmit}
            language={language}
            t={t}
          />
        )}

        {/* PANEL 3: EDIT EXISTING TRANSACTION */}
        {editingTx && (
          <PartyKhataEditTxForm
            editingTx={editingTx}
            isBuyer={isBuyer}
            editAmount={editAmount}
            setEditAmount={setEditAmount}
            editDateBS={editDateBS}
            setEditDateBS={setEditDateBS}
            editCategory={editCategory}
            setEditCategory={setEditCategory}
            editSubCategory={editSubCategory}
            setEditSubCategory={setEditSubCategory}
            editPaymentMethod={editPaymentMethod}
            setEditPaymentMethod={setEditPaymentMethod}
            editPartyEffect={editPartyEffect}
            setEditPartyEffect={setEditPartyEffect}
            editAccountId={editAccountId}
            setEditAccountId={setEditAccountId}
            editNotes={editNotes}
            setEditNotes={setEditNotes}
            accounts={accounts}
            isSubmitting={isSubmitting}
            submitError={submitError}
            onCancel={() => setEditingTx(null)}
            onSubmit={handleSaveEditTx}
            language={language}
            t={t}
          />
        )}

        {/* PANEL 2: ALREADY PAID / RECONCILE BALANCE */}
        {activePanel === 'RECONCILE' && (
          <PartyKhataReconcilePanel
            isBuyer={isBuyer}
            reconcileTab={reconcileTab}
            setReconcileTab={setReconcileTab}
            adjustedBalance={adjustedBalance}
            setAdjustedBalance={setAdjustedBalance}
            pendingBal={pendingBal}
            advanceBal={advanceBal}
            linkSearch={linkSearch}
            setLinkSearch={setLinkSearch}
            candidateUnlinked={candidateUnlinked}
            isSubmitting={isSubmitting}
            submitError={submitError}
            onDirectBalanceAdjust={handleDirectBalanceAdjust}
            onLinkExistingTx={handleLinkExistingTx}
            getDisplayCategory={getDisplayCategory}
            getDisplayNotes={getDisplayNotes}
            formatDate={formatDate}
            formatCurrency={formatCurrency}
            language={language}
          />
        )}

        {/* Khata Ledger Statements Table + Mobile Cards + Delete Confirmation Overlay */}
        <PartyKhataLedgerTable
          party={party}
          isBuyer={isBuyer}
          transactions={transactions}
          loading={loading}
          getDisplayCategory={getDisplayCategory}
          getDisplayNotes={getDisplayNotes}
          formatDate={formatDate}
          formatCurrency={formatCurrency}
          onStartEditTx={startEditTx}
          onQuickApplyToDue={handleQuickApplyToDue}
          onRequestDeleteTx={(tx) => setDeleteTargetTx(tx)}
          deleteTargetTx={deleteTargetTx}
          setDeleteTargetTx={setDeleteTargetTx}
          isSubmitting={isSubmitting}
          onConfirmDeleteTx={handleConfirmDeleteTx}
          language={language}
          t={t}
        />
        </div>

        {/* Modal Footer */}
        <div className="px-4 py-3 pb-[max(0.875rem,env(safe-area-inset-bottom))] sm:pb-3.5 bg-stone-50 border-t border-stone-200 flex justify-between items-center text-xs text-stone-500 shrink-0 print:hidden">
          <span className="truncate pr-2">{party.name} • {isBuyer ? 'Customer Ledger' : 'Vendor Ledger'}</span>
          <button
            onClick={onClose}
            className="px-4 py-2 bg-stone-200 hover:bg-stone-300 text-stone-800 font-semibold rounded-xl transition-colors shrink-0"
          >
            {t.cancel || 'Close'}
          </button>
        </div>
      </div>
    </div>
  );
}
