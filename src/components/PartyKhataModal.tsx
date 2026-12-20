import React, { useState, useEffect } from 'react';
import {
  X,
  CheckCircle2,
  CreditCard,
  Printer,
  SlidersHorizontal
} from 'lucide-react';
import { Party, Transaction, BankAccount } from '../types';
import { useAppStore } from '../store';
import { translations } from '../lib/translations';
import { collection, query, where, onSnapshot, runTransaction, doc, updateDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import NepaliDate from 'nepali-datetime';
import { sortTransactionsDesc } from '../lib/nepaliDateHelper';
import { useFormatters } from '../hooks/useFormatters';
import { getTxPartyDelta, deleteTransactionAtomically } from '../lib/firestoreAtomic';
import PartyKhataSettlementForm from './parties/PartyKhataSettlementForm';
import PartyKhataEditTxForm from './parties/PartyKhataEditTxForm';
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
  const [accounts, setAccounts] = useState<BankAccount[]>([]);
  const [loading, setLoading] = useState(true);

  // Active Panel State: 'NONE' | 'SETTLE' | 'RECONCILE'
  const [activePanel, setActivePanel] = useState<'NONE' | 'SETTLE' | 'RECONCILE'>('NONE');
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
      if (aList.length > 0 && !settleAccountId) {
        setSettleAccountId(aList[0].id);
        setSettlePaymentMethod(aList[0].type || 'CASH');
      }
    });

    return () => {
      unsubTx();
      unsubAcc();
    };
  }, [party?.id, farmId, isOpen]);

  if (!isOpen || !party) return null;

  const isBuyer = party.type === 'BUYER';
  const pendingBal = Number(party.pendingBalance) || 0;

  // Compute Khata status text & style
  const getStatusInfo = () => {
    if (isBuyer) {
      if (pendingBal > 0) {
        return {
          badgeText: `${language === 'ne' ? 'लिन बाँकी (You\'ll Get)' : "You'll Get"}: Rs. ${pendingBal.toLocaleString()}`,
          badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-300',
        };
      } else if (pendingBal === 0) {
        return {
          badgeText: language === 'ne' ? 'हिसाब चुक्ता (Settled)' : 'Fully Settled',
          badgeClass: 'bg-stone-100 text-stone-700 border-stone-300',
        };
      } else {
        return {
          badgeText: `${language === 'ne' ? 'अग्रिम प्राप्त' : 'Advance Credit'}: Rs. ${Math.abs(pendingBal).toLocaleString()}`,
          badgeClass: 'bg-blue-100 text-blue-800 border-blue-300',
        };
      }
    } else {
      if (pendingBal > 0) {
        return {
          badgeText: `${language === 'ne' ? 'दिन बाँकी (You\'ll Give)' : "You'll Give"}: Rs. ${pendingBal.toLocaleString()}`,
          badgeClass: 'bg-rose-100 text-rose-800 border-rose-300',
        };
      } else if (pendingBal === 0) {
        return {
          badgeText: language === 'ne' ? 'हिसाब चुक्ता (Settled)' : 'Fully Settled',
          badgeClass: 'bg-stone-100 text-stone-700 border-stone-300',
        };
      } else {
        return {
          badgeText: `${language === 'ne' ? 'अग्रिम भुक्तान' : 'Advance Paid'}: Rs. ${Math.abs(pendingBal).toLocaleString()}`,
          badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-300',
        };
      }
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
      await runTransaction(db, async (t) => {
        const partyRef = doc(db, 'parties', party.id);
        const partyDoc = await t.get(partyRef);
        if (!partyDoc.exists()) {
          throw new Error('Party does not exist');
        }

        let accRef = null;
        let accDoc = null;
        if (settleAccountId && settlePaymentMethod !== 'CREDIT') {
          accRef = doc(db, 'bankAccounts', settleAccountId);
          accDoc = await t.get(accRef);
        }

        const currentPending = Number(partyDoc.data().pendingBalance) || 0;
        const newPending = currentPending - amountNum;

        const txType = isBuyer ? 'INCOME' : 'EXPENSE';
        const fallbackCategory = isBuyer
          ? (language === 'ne' ? 'ग्राहक भुक्तानी प्राप्त' : 'Customer Payment Received')
          : (language === 'ne' ? 'आपूर्तिकर्ता भुक्तानी' : 'Supplier Bill Payment');
        const resolvedCategory = settleCategory.trim() || party.balanceCategory || fallbackCategory;
        const resolvedSubCategory = settleSubCategory.trim() || party.balanceSubCategory || '';
        const resolvedNotes =
          settleNotes.trim() ||
          party.balanceReason ||
          (isBuyer
            ? (language === 'ne' ? `${party.name} बाट भुक्तानी प्राप्त` : `Payment received from ${party.name}`)
            : (language === 'ne' ? `${party.name} लाई भुक्तानी` : `Payment made to ${party.name}`));

        t.update(partyRef, { pendingBalance: newPending });

        if (accRef && accDoc && accDoc.exists()) {
          const curAccBal = Number(accDoc.data().currentBalance) || 0;
          const newAccBal = isBuyer
            ? curAccBal + amountNum
            : curAccBal - amountNum;
          t.update(accRef, { currentBalance: newAccBal });
        }

        const newTxRef = doc(collection(db, 'transactions'));
        t.set(newTxRef, {
          farmId,
          type: txType,
          amount: amountNum,
          category: resolvedCategory,
          subCategory: resolvedSubCategory,
          partyId: party.id,
          accountId: settleAccountId || null,
          paymentMethod: settlePaymentMethod,
          dateBS: settleDateBS,
          notes: resolvedNotes,
          partyBalanceEffect: 'REDUCE_DUE',
          createdAt: Date.now(),
        });
      });

      setSettleAmount('');
      setSettleCategory('');
      setSettleSubCategory('');
      setSettleNotes('');
      setActivePanel('NONE');
      setSuccessMsg(language === 'ne' ? 'भुक्तानी सफलतापूर्वक दर्ता गरियो।' : 'Payment recorded successfully.');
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
    setEditPaymentMethod(tx.paymentMethod || 'CASH');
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

        const oldAccId = oldTx.accountId && oldTx.paymentMethod !== 'CREDIT' ? oldTx.accountId : '';
        const newAccId = editPaymentMethod !== 'CREDIT' ? editAccountId : '';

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

        const newEffect: 'ADD_DUE' | 'REDUCE_DUE' | 'NONE' =
          editPaymentMethod === 'CREDIT'
            ? 'ADD_DUE'
            : oldTx.partyBalanceEffect === 'NONE'
            ? 'NONE'
            : 'REDUCE_DUE';

        const oldDelta = getTxPartyDelta(oldTx);
        const newDelta = getTxPartyDelta({
          amount: newAmt,
          paymentMethod: editPaymentMethod,
          partyBalanceEffect: newEffect,
        });
        const curPending = Number(partySnap.data().pendingBalance) || 0;
        t.update(partyRef, { pendingBalance: curPending - oldDelta + newDelta });

        t.update(txRef, {
          amount: newAmt,
          dateBS: editDateBS,
          category: editCategory.trim() || oldTx.category,
          subCategory: editSubCategory.trim(),
          paymentMethod: editPaymentMethod,
          accountId: editPaymentMethod === 'CREDIT' ? null : (newAccId || null),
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

  // Mark as Paid / Adjust Pending Balance directly WITHOUT duplicating an expense
  const handleDirectBalanceAdjust = async (targetBalance: number) => {
    if (!party) return;
    setIsSubmitting(true);
    setSubmitError(null);
    setSuccessMsg(null);
    try {
      await updateDoc(doc(db, 'parties', party.id), {
        pendingBalance: Number(targetBalance) || 0,
      });
      setActivePanel('NONE');
      setSuccessMsg(
        language === 'ne'
          ? 'बाँकी हिसाब सफलतापूर्वक अद्यावधिक गरियो (दोहोरो खर्च नजोडी)।'
          : 'Pending balance updated without creating duplicate expenses.'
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

  return (
    <div className="fixed inset-0 bg-stone-900/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-2 sm:p-4 z-50 animate-in fade-in duration-200">
      <div className="bg-white rounded-2xl sm:rounded-3xl w-full max-w-3xl max-h-[92dvh] flex flex-col shadow-2xl border border-stone-200 overflow-hidden">
        {/* Header */}
        <div className="p-4 sm:p-6 bg-stone-50/80 border-b border-stone-200 flex items-start justify-between shrink-0">
          <div className="flex items-start space-x-4">
            <div className={`w-12 h-12 rounded-2xl flex items-center justify-center font-bold text-lg text-white shadow-xs ${
              isBuyer ? 'bg-gradient-to-br from-emerald-600 to-teal-700' : 'bg-gradient-to-br from-rose-600 to-red-700'
            }`}>
              {party.name.charAt(0)}
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h3 className="text-xl font-extrabold text-stone-900">{party.name}</h3>
                <span className={`px-2.5 py-0.5 text-xs font-bold rounded-full uppercase ${
                  isBuyer ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                }`}>
                  {isBuyer ? t.buyers : t.suppliers}
                </span>
              </div>
              <p className="text-xs text-stone-500 mt-1">
                {party.phone} {party.address ? `• ${party.address}` : ''} {party.panVat ? `• PAN: ${party.panVat}` : ''}
              </p>
            </div>
          </div>
          <div className="flex items-center space-x-2">
            <button 
              onClick={() => window.print()}
              className="p-2 text-stone-400 hover:text-stone-700 hover:bg-stone-200/50 rounded-xl transition-colors"
              title="Print Khata"
            >
              <Printer size={18} />
            </button>
            <button 
              onClick={onClose}
              className="p-2 text-stone-400 hover:text-stone-700 hover:bg-stone-200/50 rounded-xl transition-colors"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto min-h-0">
        {/* Khata Hero Balance Banner */}
        <div className="p-4 sm:p-6 bg-stone-900 text-white flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-stone-800">
          <div>
            <span className="text-xs text-stone-400 uppercase tracking-wider font-semibold block">
              {language === 'ne' ? 'वर्तमान खाता स्थिति (Current Khata Status)' : 'Current Khata Status'}
            </span>
            <div className="text-2xl sm:text-3xl font-black text-white mt-1">
              {formatCurrency(Math.abs(pendingBal))}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span className={`px-3 py-1 text-xs font-extrabold rounded-full border ${statusInfo.badgeClass}`}>
                {statusInfo.badgeText}
              </span>
              {(party.balanceCategory || party.balanceSubCategory) && (
                <span className="px-3 py-1 text-xs font-medium rounded-full bg-stone-800 text-emerald-300 border border-stone-700">
                  {language === 'ne' ? 'वर्ग: ' : 'Category: '}
                  {party.balanceSubCategory ? `${party.balanceCategory} › ${party.balanceSubCategory}` : party.balanceCategory}
                </span>
              )}
              {party.balanceReason && (
                <span className="px-3 py-1 text-xs font-medium rounded-full bg-stone-800 text-amber-200 border border-stone-700">
                  {language === 'ne' ? 'विवरण: ' : 'For: '}{party.balanceReason}
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => {
                setSubmitError(null);
                setSuccessMsg(null);
                setEditingTx(null);
                setActivePanel(prev => {
                  const next = prev === 'SETTLE' ? 'NONE' : 'SETTLE';
                  if (next === 'SETTLE') {
                    if (pendingBal > 0 && !settleAmount) {
                      setSettleAmount(String(pendingBal));
                    }
                    if (!settleCategory && party.balanceCategory) {
                      setSettleCategory(party.balanceCategory);
                      setSettleSubCategory(party.balanceSubCategory || '');
                    }
                    if (!settleNotes && party.balanceReason) {
                      setSettleNotes(party.balanceReason);
                    }
                  }
                  return next;
                });
              }}
              className={`flex items-center justify-center space-x-2 px-4 py-2.5 font-bold rounded-xl shadow-md transition-all active:scale-98 text-xs sm:text-sm ${
                activePanel === 'SETTLE'
                  ? 'bg-stone-700 text-white'
                  : 'bg-emerald-500 hover:bg-emerald-400 text-stone-950'
              }`}
            >
              <CreditCard size={16} />
              <span>
                {activePanel === 'SETTLE'
                  ? (language === 'ne' ? 'बन्द गर्नुहोस्' : 'Close Form')
                  : (t.recordSettlement || 'Record Settlement')}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setSubmitError(null);
                setSuccessMsg(null);
                setAdjustedBalance('0');
                setActivePanel(prev => prev === 'RECONCILE' ? 'NONE' : 'RECONCILE');
              }}
              className={`flex items-center justify-center space-x-2 px-4 py-2.5 font-semibold rounded-xl border transition-all active:scale-98 text-xs sm:text-sm ${
                activePanel === 'RECONCILE'
                  ? 'bg-amber-500 text-stone-950 border-amber-400'
                  : 'bg-stone-800 hover:bg-stone-700 text-stone-100 border-stone-700'
              }`}
            >
              <SlidersHorizontal size={16} />
              <span>
                {language === 'ne' ? 'पहिले नै तिरिसकेको? (हिसाब मिलान)' : 'Already Paid? (Reconcile)'}
              </span>
            </button>
          </div>
        </div>

        {/* Success Notice */}
        {successMsg && (
          <div className="mx-5 mt-4 p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium rounded-xl flex items-center justify-between">
            <span className="flex items-center space-x-2">
              <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
              <span>{successMsg}</span>
            </span>
            <button onClick={() => setSuccessMsg(null)} className="text-emerald-600 font-bold ml-2">✕</button>
          </div>
        )}

        {/* PANEL 1: NEW SETTLEMENT FORM */}
        {activePanel === 'SETTLE' && (
          <PartyKhataSettlementForm
            isBuyer={isBuyer}
            pendingBal={pendingBal}
            settleAmount={settleAmount}
            setSettleAmount={setSettleAmount}
            settleDateBS={settleDateBS}
            setSettleDateBS={setSettleDateBS}
            settleAccountId={settleAccountId}
            setSettleAccountId={setSettleAccountId}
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
            reconcileTab={reconcileTab}
            setReconcileTab={setReconcileTab}
            adjustedBalance={adjustedBalance}
            setAdjustedBalance={setAdjustedBalance}
            pendingBal={pendingBal}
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

        {/* Khata Ledger Statements Table + Delete Confirmation Overlay */}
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
        <div className="p-4 bg-stone-50 border-t border-stone-200 flex justify-between items-center text-xs text-stone-500 shrink-0">
          <span>{party.name} • {isBuyer ? 'Customer Ledger' : 'Vendor Ledger'}</span>
          <button
            onClick={onClose}
            className="px-4 py-2 bg-stone-200 hover:bg-stone-300 text-stone-800 font-semibold rounded-xl transition-colors"
          >
            {t.cancel || 'Close'}
          </button>
        </div>
      </div>
    </div>
  );
}
