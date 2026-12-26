import React, { useState, useEffect } from 'react';
import {
  X,
  Trash2,
  Edit2,
  TrendingUp,
  ArrowUpRight,
  ArrowDownRight,
  Skull,
  ShoppingBag,
  PackagePlus,
  AlertCircle,
  Save,
  Loader2,
} from 'lucide-react';
import { BankAccount, Batch, LivestockLog, LivestockSpecies, Party, Transaction } from '../../types';
import NepaliDatePicker from '../NepaliDatePicker';
import { EffectiveSalePayment, getAliveCount, getMortalityPercent } from './livestockUtils';

export interface EditLivestockLogPayload {
  quantity: number;
  dateBS: string;
  partyId: string;
  partyName: string;
  amount: number;
  receivedAmount: number;
  paymentMethod: 'CASH' | 'BANK' | 'WALLET';
  accountId: string;
  notes: string;
  syncToLedger?: boolean;
}

interface LivestockHistoryModalProps {
  activeHistoryBatch: Batch | null;
  activeHistoryLogs: LivestockLog[];
  parties: Party[];
  buyers: Party[];
  suppliers: Party[];
  accounts: BankAccount[];
  mortalityQuickReasons: string[];
  revertingLogId: string | null;
  onCloseHistory: () => void;
  onToggleStatus: (b: Batch) => void;
  onRevertLog: (l: LivestockLog) => void;
  onSaveEditLog: (log: LivestockLog, edited: EditLivestockLogPayload) => Promise<void>;
  onSyncSaleLog?: (
    log: LivestockLog,
    paymentMethod: 'CASH' | 'BANK' | 'WALLET',
    accountId: string
  ) => Promise<void>;
  onSyncAllUnlinkedSales?: (
    logsToSync: LivestockLog[],
    paymentMethod: 'CASH' | 'BANK' | 'WALLET',
    accountId: string
  ) => Promise<void>;
  deleteTargetBatch: Batch | null;
  setDeleteTargetBatch: (b: Batch | null) => void;
  isDeletingBatch: boolean;
  onConfirmDeleteBatch: () => void;
  getSpeciesLabel: (species?: LivestockSpecies) => string;
  getSupplierDisplay: (b: Batch) => string;
  getBatchFinancials: (b: Batch) => {
    totalExpense: number;
    totalIncome: number;
    paidIncome?: number;
    creditIncome?: number;
    netProfit: number;
    linkedTxs?: Transaction[];
  };
  allTransactions?: Transaction[];
  effectiveSalePayments?: Map<string, EffectiveSalePayment>;
  autoMatchedTxIds?: Map<string, string>;
  formatDate: (dateBS: string) => string;
  formatCurrency: (val: number) => string;
  language: 'en' | 'ne';
  t: any;
}

export default function LivestockHistoryModal({
  activeHistoryBatch,
  activeHistoryLogs,
  parties,
  buyers,
  suppliers,
  accounts,
  mortalityQuickReasons,
  revertingLogId,
  onCloseHistory,
  onToggleStatus,
  onRevertLog,
  onSaveEditLog,
  onSyncSaleLog,
  onSyncAllUnlinkedSales,
  deleteTargetBatch,
  setDeleteTargetBatch,
  isDeletingBatch,
  onConfirmDeleteBatch,
  getSpeciesLabel,
  getSupplierDisplay,
  getBatchFinancials,
  allTransactions,
  effectiveSalePayments,
  autoMatchedTxIds,
  formatDate,
  formatCurrency,
  language,
  t,
}: LivestockHistoryModalProps) {
  const [eventFilter, setEventFilter] = useState<'ALL' | 'MORTALITY' | 'SALE' | 'ADDITION'>('ALL');
  const [editingLog, setEditingLog] = useState<LivestockLog | null>(null);
  const [editQty, setEditQty] = useState('');
  const [editDateBS, setEditDateBS] = useState('');
  const [editPartyId, setEditPartyId] = useState('');
  const [editPartyName, setEditPartyName] = useState('');
  const [editAmount, setEditAmount] = useState('');
  const [editReceivedAmount, setEditReceivedAmount] = useState('');
  const [editPaymentMethod, setEditPaymentMethod] = useState<'CASH' | 'BANK' | 'WALLET'>('CASH');
  const [editAccountId, setEditAccountId] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editSyncToLedger, setEditSyncToLedger] = useState(true);
  const [editError, setEditError] = useState<string | null>(null);
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  const [syncMethod, setSyncMethod] = useState<'CASH' | 'BANK' | 'WALLET'>('CASH');
  const [syncAccountId, setSyncAccountId] = useState('');
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncingLogId, setSyncingLogId] = useState<string | null>(null);
  const [syncFeedback, setSyncFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  useEffect(() => {
    setEditingLog(null);
    setEditError(null);
    setIsSavingEdit(false);
    setSyncFeedback(null);
    const defaultCash = accounts.find((a) => a.status !== 'INACTIVE' && a.type === 'CASH');
    if (defaultCash) {
      setSyncMethod('CASH');
      setSyncAccountId(defaultCash.id);
    }
  }, [activeHistoryBatch?.id]);

  const resolvePartyName = (log: LivestockLog) => {
    if (log.partyId) {
      const found = parties.find((p) => p.id === log.partyId);
      if (found) return found.name;
    }
    return log.partyName || '';
  };

  const resolvePartyCode = (log: LivestockLog) => {
    if (log.partyId) {
      const found = parties.find((p) => p.id === log.partyId);
      if (found?.partyCode) return found.partyCode;
    }
    return '';
  };

  const mortalityLogs = activeHistoryLogs.filter((l) => l.eventType === 'MORTALITY');
  const saleLogs = activeHistoryLogs.filter((l) => l.eventType === 'SALE');
  const additionLogs = activeHistoryLogs.filter(
    (l) => l.eventType === 'INITIAL' || l.eventType === 'ADDITION'
  );

  const visibleLogs =
    eventFilter === 'ALL'
      ? activeHistoryLogs
      : eventFilter === 'MORTALITY'
      ? mortalityLogs
      : eventFilter === 'SALE'
      ? saleLogs
      : additionLogs;

  const logTxIds = new Set<string>();
  activeHistoryLogs.forEach((l) => {
    if (l.transactionId) logTxIds.add(l.transactionId);
    if (l.creditTransactionId) logTxIds.add(l.creditTransactionId);
  });

  const batchFin = activeHistoryBatch ? getBatchFinancials(activeHistoryBatch) : null;
  const otherLinkedTxs = (batchFin?.linkedTxs || []).filter((tx) => !logTxIds.has(tx.id));

  const activeAccounts = accounts.filter((a) => a.status !== 'INACTIVE');
  const matchingEditAccounts = activeAccounts.filter((a) => a.type === editPaymentMethod);
  const matchingSyncAccounts = activeAccounts.filter((a) => a.type === syncMethod);

  const isLogLinkedTx = (l: LivestockLog) => {
    const txs = allTransactions || batchFin?.linkedTxs || [];
    const hasPaid = Boolean(l.transactionId && txs.some((tx) => tx.id === l.transactionId));
    const hasCredit = Boolean(l.creditTransactionId && txs.some((tx) => tx.id === l.creditTransactionId));
    const hasKhataSettlement = Boolean(
      (effectiveSalePayments?.get(l.id)?.matchedSettlementTxIds.length || 0) > 0
    );
    const hasAutoMatch = Boolean(autoMatchedTxIds?.has(l.id));
    return hasPaid || hasCredit || hasKhataSettlement || hasAutoMatch;
  };

  const unlinkedSaleLogs = saleLogs.filter((l) => {
    const amt = Number(l.amount) || 0;
    return amt > 0 && !isLogLinkedTx(l);
  });

  const handleTriggerSyncOne = async (log: LivestockLog) => {
    if (!onSyncSaleLog || isSyncing) return;
    setSyncingLogId(log.id);
    setSyncFeedback(null);
    try {
      const targetAcc = syncAccountId || matchingSyncAccounts[0]?.id || '';
      await onSyncSaleLog(log, syncMethod, targetAcc);
      setSyncFeedback({
        type: 'ok',
        msg:
          language === 'ne'
            ? 'बिक्री रकम आम्दानी, कारोबार र क्रेताको खातामा सफलतापूर्वक जोडियो।'
            : 'Sale synced to Income, Transactions & Buyer Khata.',
      });
    } catch (err: any) {
      setSyncFeedback({
        type: 'err',
        msg: err?.message || (language === 'ne' ? 'जोड्न सकिएन।' : 'Failed to sync sale.'),
      });
    } finally {
      setSyncingLogId(null);
    }
  };

  const handleTriggerSyncAll = async () => {
    if (!onSyncAllUnlinkedSales || unlinkedSaleLogs.length === 0 || isSyncing) return;
    setIsSyncing(true);
    setSyncFeedback(null);
    try {
      const targetAcc = syncAccountId || matchingSyncAccounts[0]?.id || '';
      await onSyncAllUnlinkedSales(unlinkedSaleLogs, syncMethod, targetAcc);
      setSyncFeedback({
        type: 'ok',
        msg:
          language === 'ne'
            ? `${unlinkedSaleLogs.length} वटा अधूरा बिक्रीहरू आम्दानी, कारोबार र क्रेताको खातामा जोडियो!`
            : `Synced ${unlinkedSaleLogs.length} sale(s) to Income, Transactions & Buyer Khata!`,
      });
    } catch (err: any) {
      setSyncFeedback({
        type: 'err',
        msg: err?.message || (language === 'ne' ? 'जोड्न सकिएन।' : 'Failed to sync sales.'),
      });
    } finally {
      setIsSyncing(false);
    }
  };

  const openEditLogModal = (log: LivestockLog) => {
    const linkedPaidTx = (batchFin?.linkedTxs || []).find(
      (tx) => tx.id === log.transactionId && tx.paymentMethod !== 'CREDIT'
    );
    const pm =
      linkedPaidTx?.paymentMethod === 'BANK' || linkedPaidTx?.paymentMethod === 'WALLET'
        ? linkedPaidTx.paymentMethod
        : 'CASH';
    const defaultAcc =
      linkedPaidTx?.accountId ||
      activeAccounts.find((a) => a.type === pm)?.id ||
      '';

    const total = Number(log.amount) || 0;
    const rec =
      log.eventType === 'SALE'
        ? log.receivedAmount !== undefined
          ? Number(log.receivedAmount) || 0
          : log.remainingAmount !== undefined
          ? Math.max(0, total - (Number(log.remainingAmount) || 0))
          : total
        : total;

    setEditingLog(log);
    setEditQty(String(log.quantity ?? 0));
    setEditDateBS(log.dateBS || '');
    setEditPartyId(log.partyId || '');
    setEditPartyName(resolvePartyName(log));
    setEditAmount(String(total));
    setEditReceivedAmount(String(rec));
    setEditPaymentMethod(pm);
    setEditAccountId(defaultAcc);
    setEditNotes(log.notes || '');
    setEditSyncToLedger(true);
    setEditError(null);
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingLog || isSavingEdit) return;

    const qty = Number(editQty);
    const minQty = editingLog.eventType === 'INITIAL' ? 0 : 1;
    if (isNaN(qty) || qty < minQty) {
      setEditError(
        language === 'ne'
          ? `कृपया ${minQty} वा सोभन्दा बढी संख्या लेख्नुहोस्।`
          : `Please enter a quantity of at least ${minQty}.`
      );
      return;
    }

    const total = Math.max(0, Number(editAmount) || 0);
    const rec = editingLog.eventType === 'SALE' ? Math.max(0, Number(editReceivedAmount) || 0) : total;

    if (editingLog.eventType === 'SALE' && rec > total) {
      setEditError(
        language === 'ne'
          ? 'प्राप्त रकम जम्मा बिक्री रकमभन्दा बढी हुन सक्दैन।'
          : 'Received amount cannot exceed Total Sale Amount.'
      );
      return;
    }

    const hasLinkedTx = Boolean(editingLog.transactionId || editingLog.creditTransactionId);
    const willSync = editingLog.eventType === 'SALE' && (hasLinkedTx || editSyncToLedger);
    const rem = editingLog.eventType === 'SALE' ? Math.max(0, total - rec) : 0;

    if (editingLog.eventType === 'SALE' && willSync && rem > 0 && !editPartyId) {
      setEditError(
        language === 'ne'
          ? 'बाँकी रकम (उधारो) भएकोले कृपया क्रेता/ग्राहक छान्नुहोस्।'
          : 'Please select a Buyer/Customer when there is a remaining credit balance.'
      );
      return;
    }

    setIsSavingEdit(true);
    setEditError(null);
    try {
      await onSaveEditLog(editingLog, {
        quantity: qty,
        dateBS: editDateBS,
        partyId: editPartyId,
        partyName: editPartyName,
        amount: total,
        receivedAmount: rec,
        paymentMethod: editPaymentMethod,
        accountId: editAccountId,
        notes: editNotes.trim(),
        syncToLedger: willSync,
      });
      setEditingLog(null);
    } catch (err: any) {
      setEditError(
        err?.message || (language === 'ne' ? 'विवरण अद्यावधिक गर्न सकिएन।' : 'Failed to update record.')
      );
    } finally {
      setIsSavingEdit(false);
    }
  };

  const editTotalNum = Math.max(0, Number(editAmount) || 0);
  const editRecNum = Math.max(0, Number(editReceivedAmount) || 0);
  const editRemNum = editingLog?.eventType === 'SALE' ? Math.max(0, editTotalNum - editRecNum) : 0;
  const editHasLinkedTx = Boolean(editingLog?.transactionId || editingLog?.creditTransactionId);
  const editWillShowAccount = Boolean(
    editingLog &&
      ((editHasLinkedTx &&
        ((editingLog.eventType === 'SALE' && editRecNum > 0) ||
          (editingLog.eventType !== 'SALE' && editTotalNum > 0))) ||
        (editingLog.eventType === 'SALE' && !editHasLinkedTx && editSyncToLedger && editRecNum > 0))
  );

  return (
    <>
      {/* Modal 3: Batch History & Financial Ledger */}
      {activeHistoryBatch && batchFin && (
        <div className="fixed inset-0 z-50 bg-stone-900/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl w-full max-w-4xl max-h-[92dvh] overflow-y-auto shadow-2xl border border-stone-200">
            <div className="sticky top-0 bg-white z-10 flex items-center justify-between px-5 py-4 border-b border-stone-200">
              <div>
                <h2 className="text-lg font-bold text-stone-800">{activeHistoryBatch.batchName}</h2>
                <p className="text-xs text-stone-500 mt-0.5">
                  {getSpeciesLabel(activeHistoryBatch.species)} · {t.purchasedFromSupplier || 'Supplier'}:{' '}
                  {getSupplierDisplay(activeHistoryBatch)} · {formatDate(activeHistoryBatch.startDateBS)}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => onToggleStatus(activeHistoryBatch)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                    activeHistoryBatch.status === 'ACTIVE'
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                      : 'bg-stone-100 text-stone-700 border-stone-200 hover:bg-stone-200'
                  }`}
                >
                  {activeHistoryBatch.status === 'ACTIVE'
                    ? language === 'ne'
                      ? 'सम्पन्न चिन्ह लगाउनुहोस्'
                      : 'Mark Completed'
                    : language === 'ne'
                    ? 'पुन: सक्रिय गर्नुहोस्'
                    : 'Reopen Batch'}
                </button>
                <button
                  onClick={onCloseHistory}
                  className="p-1.5 text-stone-400 hover:text-stone-600 hover:bg-stone-100 rounded-lg"
                >
                  <X size={20} />
                </button>
              </div>
            </div>

            <div className="p-5 space-y-5">
              {/* Count Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <div className="p-3 rounded-xl bg-stone-50 border border-stone-200">
                  <div className="text-xs text-stone-500">{t.initialQuantity || 'Purchased'}</div>
                  <div className="text-lg font-bold text-stone-800 tabular-nums">
                    {(Number(activeHistoryBatch.initialCount) || 0).toLocaleString()}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-sky-50 border border-sky-200">
                  <div className="text-xs text-sky-700">{t.addedQuantity || 'Added'}</div>
                  <div className="text-lg font-bold text-sky-700 tabular-nums">
                    +{(Number(activeHistoryBatch.addedCount) || 0).toLocaleString()}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200">
                  <div className="text-xs text-rose-700">
                    {t.mortalityDead || 'Dead'} ({getMortalityPercent(activeHistoryBatch)}%)
                  </div>
                  <div className="text-lg font-bold text-rose-600 tabular-nums">
                    -{(Number(activeHistoryBatch.deadCount) || 0).toLocaleString()}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-indigo-50 border border-indigo-200">
                  <div className="text-xs text-indigo-700">{t.soldQuantity || 'Sold'}</div>
                  <div className="text-lg font-bold text-indigo-700 tabular-nums">
                    -{(Number(activeHistoryBatch.soldCount) || 0).toLocaleString()}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 col-span-2 sm:col-span-1">
                  <div className="text-xs text-emerald-700 font-semibold">{t.currentAlive || 'Alive'}</div>
                  <div className="text-xl font-extrabold text-emerald-700 tabular-nums">
                    {getAliveCount(activeHistoryBatch).toLocaleString()}
                  </div>
                </div>
              </div>

              {/* Financial Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-3.5 rounded-xl border border-stone-200 flex items-center justify-between">
                  <div>
                    <div className="text-xs text-stone-500">{t.totalExpense || 'Total Expense'}</div>
                    <div className="text-base font-bold text-rose-600 tabular-nums">
                      {formatCurrency(batchFin.totalExpense)}
                    </div>
                  </div>
                  <ArrowDownRight size={18} className="text-rose-500" />
                </div>
                <div className="p-3.5 rounded-xl border border-stone-200 flex items-center justify-between">
                  <div>
                    <div className="text-xs text-stone-500">{t.totalIncome || 'Total Income'}</div>
                    <div className="text-base font-bold text-emerald-700 tabular-nums">
                      {formatCurrency(batchFin.totalIncome)}
                    </div>
                    {(batchFin.creditIncome || 0) > 0 && (
                      <div className="text-[11px] text-rose-600 font-semibold mt-0.5 tabular-nums">
                        {language === 'ne'
                          ? 'उधारो बाँकी (आम्दानीमा नजोडिएको)'
                          : 'Pending Due (not in income)'}
                        : {formatCurrency(batchFin.creditIncome || 0)}
                      </div>
                    )}
                  </div>
                  <ArrowUpRight size={18} className="text-emerald-600" />
                </div>
                <div className="p-3.5 rounded-xl border border-stone-200 flex items-center justify-between">
                  <div>
                    <div className="text-xs text-stone-500">{t.batchProfitLoss || 'Net Profit / Loss'}</div>
                    <div
                      className={`text-base font-extrabold tabular-nums ${
                        batchFin.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-600'
                      }`}
                    >
                      {formatCurrency(batchFin.netProfit)}
                    </div>
                  </div>
                  <TrendingUp
                    size={18}
                    className={batchFin.netProfit >= 0 ? 'text-emerald-600' : 'text-rose-500'}
                  />
                </div>
              </div>

              {/* Event Filter Tabs */}
              <div>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
                  <h3 className="text-sm font-bold text-stone-800">
                    {language === 'ne'
                      ? 'विस्तृत इतिहास (मृत्यु कारण र बिक्री विवरण सहित)'
                      : 'Detailed Event History (Mortality Causes & Sales)'}
                  </h3>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setEventFilter('ALL')}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors ${
                        eventFilter === 'ALL'
                          ? 'bg-stone-800 text-white border-stone-800'
                          : 'bg-stone-50 text-stone-600 border-stone-200 hover:bg-stone-100'
                      }`}
                    >
                      {language === 'ne' ? 'सबै' : 'All'} ({activeHistoryLogs.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setEventFilter('MORTALITY')}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors inline-flex items-center gap-1 ${
                        eventFilter === 'MORTALITY'
                          ? 'bg-rose-600 text-white border-rose-600'
                          : 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'
                      }`}
                    >
                      <Skull size={12} />
                      <span>
                        {language === 'ne' ? 'मृत्यु विवरण' : 'Mortality'} ({mortalityLogs.length})
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setEventFilter('SALE')}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors inline-flex items-center gap-1 ${
                        eventFilter === 'SALE'
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100'
                      }`}
                    >
                      <ShoppingBag size={12} />
                      <span>
                        {language === 'ne' ? 'बिक्री विवरण' : 'Sales'} ({saleLogs.length})
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setEventFilter('ADDITION')}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors inline-flex items-center gap-1 ${
                        eventFilter === 'ADDITION'
                          ? 'bg-sky-600 text-white border-sky-600'
                          : 'bg-sky-50 text-sky-700 border-sky-200 hover:bg-sky-100'
                      }`}
                    >
                      <PackagePlus size={12} />
                      <span>
                        {language === 'ne' ? 'खरिद / थप' : 'Purchase / Added'} ({additionLogs.length})
                      </span>
                    </button>
                  </div>
                </div>

                {/* Unlinked Sales Sync Banner */}
                {syncFeedback && (
                  <div
                    className={`mb-3 p-3 rounded-xl border text-xs font-semibold flex items-center justify-between ${
                      syncFeedback.type === 'ok'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-rose-50 border-rose-200 text-rose-700'
                    }`}
                  >
                    <span>{syncFeedback.msg}</span>
                    <button
                      type="button"
                      onClick={() => setSyncFeedback(null)}
                      className="font-bold ml-2"
                    >
                      ✕
                    </button>
                  </div>
                )}

                {unlinkedSaleLogs.length > 0 && onSyncAllUnlinkedSales && (
                  <div className="mb-3 p-3.5 rounded-xl bg-amber-50 border border-amber-300 space-y-2.5">
                    <div className="flex items-start gap-2 text-amber-900">
                      <AlertCircle size={17} className="shrink-0 mt-0.5 text-amber-600" />
                      <div className="text-xs leading-relaxed">
                        <strong>
                          {language === 'ne'
                            ? `${unlinkedSaleLogs.length} वटा बिक्री रेकर्ड कारोबार र क्रेताको खातामा जोडिएको छैन।`
                            : `${unlinkedSaleLogs.length} sale record(s) are not yet synced to Transactions & Buyer Khata.`}
                        </strong>{' '}
                        <span>
                          {language === 'ne'
                            ? 'तलबाट प्राप्त रकम जम्मा हुने खाता छानेर एकै क्लिकमा प्राप्त रकम आम्दानी/कारोबारमा र बाँकी रकम क्रेताको "लिन बाँकी" खातामा जोड्नुहोस्।'
                            : 'Choose an account below to sync received amounts into Income/Transactions and remaining dues into Buyer Khata.'}
                        </span>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={syncMethod}
                        onChange={(e) => {
                          const nextMethod = e.target.value as 'CASH' | 'BANK' | 'WALLET';
                          const nextAcc = activeAccounts.find((a) => a.type === nextMethod);
                          setSyncMethod(nextMethod);
                          setSyncAccountId(nextAcc?.id || '');
                        }}
                        className="px-2.5 py-1.5 bg-white border border-amber-300 rounded-lg text-xs font-semibold text-stone-800"
                      >
                        <option value="CASH">{t.cash || 'Cash'}</option>
                        <option value="BANK">{t.bank || 'Bank'}</option>
                        <option value="WALLET">{t.wallet || 'Wallet'}</option>
                      </select>
                      {matchingSyncAccounts.length > 0 && (
                        <select
                          value={syncAccountId || matchingSyncAccounts[0].id}
                          onChange={(e) => setSyncAccountId(e.target.value)}
                          className="px-2.5 py-1.5 bg-white border border-amber-300 rounded-lg text-xs font-semibold text-stone-800"
                        >
                          {matchingSyncAccounts.map((acc) => (
                            <option key={acc.id} value={acc.id}>
                              {acc.name} — {formatCurrency(Number(acc.currentBalance) || 0)}
                            </option>
                          ))}
                        </select>
                      )}
                      <button
                        type="button"
                        disabled={isSyncing}
                        onClick={handleTriggerSyncAll}
                        className="ml-auto inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shadow-xs disabled:opacity-60"
                      >
                        {isSyncing && <Loader2 size={13} className="animate-spin" />}
                        <span>
                          {language === 'ne'
                            ? `सबै (${unlinkedSaleLogs.length}) कारोबार र खातामा जोड्नुहोस्`
                            : `Sync All (${unlinkedSaleLogs.length}) to Ledger & Khata`}
                        </span>
                      </button>
                    </div>
                  </div>
                )}

                {visibleLogs.length === 0 ? (
                  <div className="p-6 text-center text-sm text-stone-500 border border-stone-200 rounded-xl">
                    {language === 'ne'
                      ? 'यो श्रेणीमा अहिलेसम्म कुनै विवरण दर्ता छैन।'
                      : 'No events logged in this category yet.'}
                  </div>
                ) : (
                  <div className="overflow-x-auto border border-stone-200 rounded-xl">
                    <table className="w-full text-left border-collapse [&_th]:border [&_th]:border-stone-200 [&_td]:border [&_td]:border-stone-200 text-xs sm:text-sm">
                      <thead className="bg-stone-50 text-stone-600 text-xs">
                        <tr>
                          <th className="py-2 px-3 w-px whitespace-nowrap">{t.date || 'Date (B.S.)'}</th>
                          <th className="py-2 px-3 w-px whitespace-nowrap">
                            {language === 'ne' ? 'प्रकार' : 'Event'}
                          </th>
                          <th className="py-2 px-3 text-right w-px whitespace-nowrap">
                            {language === 'ne' ? 'संख्या' : 'Qty'}
                          </th>
                          <th className="py-2 px-3 whitespace-nowrap">
                            {language === 'ne' ? 'क्रेता / आपूर्तिकर्ता' : 'Buyer / Supplier'}
                          </th>
                          <th className="py-2 px-3 text-right whitespace-nowrap">
                            {language === 'ne' ? 'रकम विवरण' : 'Amount Details'}
                          </th>
                          <th className="py-2 px-3">
                            {language === 'ne' ? 'कारण / कैफियत' : 'Cause / Notes'}
                          </th>
                          <th className="py-2 px-3 text-center w-px whitespace-nowrap">
                            {language === 'ne' ? 'कार्यहरू' : 'Actions'}
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {visibleLogs.map((l) => {
                          const pName = resolvePartyName(l);
                          const totalAmt = Number(l.amount) || 0;
                          const eff = l.eventType === 'SALE' ? effectiveSalePayments?.get(l.id) : undefined;
                          const hasSplit =
                            l.eventType === 'SALE' &&
                            (l.receivedAmount !== undefined || l.remainingAmount !== undefined || Boolean(eff));
                          const recAmt = eff ? eff.receivedAmount : Number(l.receivedAmount) || 0;
                          const remAmt = eff ? eff.remainingAmount : Number(l.remainingAmount) || 0;
                          const settledViaKhata = eff?.settledViaKhata || 0;

                          return (
                            <tr key={l.id} className="hover:bg-stone-50/70">
                              <td className="py-2 px-3 w-px whitespace-nowrap tabular-nums text-stone-600">
                                {formatDate(l.dateBS)}
                              </td>
                              <td className="py-2 px-3 w-px whitespace-nowrap">
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                                    l.eventType === 'MORTALITY'
                                      ? 'bg-rose-100 text-rose-700'
                                      : l.eventType === 'SALE'
                                      ? 'bg-indigo-100 text-indigo-700'
                                      : l.eventType === 'ADDITION'
                                      ? 'bg-sky-100 text-sky-700'
                                      : 'bg-stone-100 text-stone-700'
                                  }`}
                                >
                                  {l.eventType === 'INITIAL'
                                    ? language === 'ne'
                                      ? 'प्रारम्भिक खरिद'
                                      : 'Initial'
                                    : l.eventType === 'MORTALITY'
                                    ? language === 'ne'
                                      ? 'मृत्यु'
                                      : 'Death'
                                    : l.eventType === 'ADDITION'
                                    ? language === 'ne'
                                      ? 'थप'
                                      : 'Added'
                                    : language === 'ne'
                                    ? 'बिक्री'
                                    : 'Sold'}
                                </span>
                              </td>
                              <td
                                className={`py-2 px-3 text-right font-bold tabular-nums w-px whitespace-nowrap ${
                                  l.eventType === 'MORTALITY'
                                    ? 'text-rose-600'
                                    : l.eventType === 'SALE'
                                    ? 'text-indigo-700'
                                    : 'text-emerald-700'
                                }`}
                              >
                                {l.eventType === 'MORTALITY' || l.eventType === 'SALE'
                                  ? `-${l.quantity}`
                                  : `+${l.quantity}`}
                              </td>
                              <td className="py-2 px-3 font-medium text-stone-800 whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  <span>{pName || '-'}</span>
                                  {resolvePartyCode(l) && (
                                    <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-stone-100 text-stone-600 border border-stone-200">
                                      {resolvePartyCode(l)}
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="py-2 px-3 text-right tabular-nums whitespace-nowrap">
                                {totalAmt > 0 ? (
                                  <div>
                                    <div className="font-bold text-stone-900">
                                      {formatCurrency(totalAmt)}
                                    </div>
                                    {hasSplit && (
                                      <div className="text-[11px] space-x-1.5 mt-0.5">
                                        <span className="text-emerald-700 font-semibold">
                                          {language === 'ne' ? 'प्राप्त' : 'Rec'}: {formatCurrency(recAmt)}
                                        </span>
                                        {remAmt > 0 && (
                                          <span className="text-rose-600 font-semibold">
                                            · {language === 'ne' ? 'बाँकी' : 'Due'}: {formatCurrency(remAmt)}
                                          </span>
                                        )}
                                        {settledViaKhata > 0 && (
                                          <div className="text-[10px] text-emerald-600 font-medium">
                                            {language === 'ne'
                                              ? `खाताबाट प्राप्त: ${formatCurrency(settledViaKhata)}`
                                              : `Received via Khata: ${formatCurrency(settledViaKhata)}`}
                                          </div>
                                        )}
                                      </div>
                                    )}
                                    {l.eventType === 'SALE' && !isLogLinkedTx(l) && (
                                      <div className="mt-1 flex items-center justify-end gap-1.5">
                                        <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300 text-[10px] font-bold">
                                          {language === 'ne' ? 'जोडिएको छैन' : 'Not synced'}
                                        </span>
                                        {onSyncSaleLog && (
                                          <button
                                            type="button"
                                            disabled={syncingLogId === l.id || isSyncing}
                                            onClick={() => handleTriggerSyncOne(l)}
                                            className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold disabled:opacity-50"
                                          >
                                            {syncingLogId === l.id
                                              ? '...'
                                              : language === 'ne'
                                              ? 'जोड्नुहोस्'
                                              : 'Sync'}
                                          </button>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                ) : (
                                  '-'
                                )}
                              </td>
                              <td className="py-2 px-3 text-stone-700">
                                {l.notes ? (
                                  <span
                                    className={
                                      l.eventType === 'MORTALITY' ? 'font-medium text-rose-800' : ''
                                    }
                                  >
                                    {l.notes}
                                  </span>
                                ) : (
                                  '-'
                                )}
                              </td>
                              <td className="py-2 px-3 text-center w-px whitespace-nowrap">
                                <div className="inline-flex items-center justify-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => openEditLogModal(l)}
                                    title={language === 'ne' ? 'विवरण सच्याउनुहोस् (Edit)' : 'Edit entry'}
                                    className="p-1.5 text-stone-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                                  >
                                    <Edit2 size={14} />
                                  </button>
                                  {l.eventType !== 'INITIAL' && (
                                    <button
                                      type="button"
                                      onClick={() => onRevertLog(l)}
                                      disabled={revertingLogId === l.id}
                                      title={
                                        language === 'ne'
                                          ? 'रेकर्ड उल्टाउनुहोस् / हटाउनुहोस्'
                                          : 'Revert & delete entry'
                                      }
                                      className="p-1.5 text-stone-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors disabled:opacity-40"
                                    >
                                      <Trash2 size={14} />
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Linked Feed / Medicine / Other Batch Transactions */}
              {otherLinkedTxs.length > 0 && (
                <div>
                  <h3 className="text-sm font-bold text-stone-800 mb-2">
                    {language === 'ne'
                      ? 'ब्याचसँग जोडिएका अन्य कारोबार (दाना / औषधि / आदि)'
                      : 'Other Batch Transactions (Feed, Medicine & Expenses)'}
                  </h3>
                  <div className="overflow-x-auto border border-stone-200 rounded-xl">
                    <table className="w-full text-left border-collapse [&_th]:border [&_th]:border-stone-200 [&_td]:border [&_td]:border-stone-200 text-xs sm:text-sm">
                      <thead className="bg-stone-50 text-stone-600 text-xs">
                        <tr>
                          <th className="py-2 px-3 w-px whitespace-nowrap">{t.date || 'Date (B.S.)'}</th>
                          <th className="py-2 px-3">{t.category || 'Category'}</th>
                          <th className="py-2 px-3">{t.paymentMethod || 'Method'}</th>
                          <th className="py-2 px-3 text-right">{t.amount || 'Amount'}</th>
                          <th className="py-2 px-3">{t.notes || 'Notes'}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {otherLinkedTxs.map((tx) => {
                          const pName = tx.partyId
                            ? parties.find((p) => p.id === tx.partyId)?.name
                            : '';
                          return (
                            <tr key={tx.id}>
                              <td className="py-2 px-3 w-px whitespace-nowrap tabular-nums text-stone-600">
                                {formatDate(tx.dateBS)}
                              </td>
                              <td className="py-2 px-3 font-medium text-stone-800">
                                {tx.subCategory ? `${tx.category} › ${tx.subCategory}` : tx.category}
                              </td>
                              <td className="py-2 px-3 text-stone-600 whitespace-nowrap">
                                {tx.paymentMethod}
                              </td>
                              <td
                                className={`py-2 px-3 text-right font-bold tabular-nums whitespace-nowrap ${
                                  tx.type === 'INCOME' ? 'text-emerald-700' : 'text-rose-600'
                                }`}
                              >
                                {tx.type === 'INCOME' ? '+' : '-'} {formatCurrency(tx.amount)}
                              </td>
                              <td className="py-2 px-3 text-stone-600">
                                {pName ? `${pName}${tx.notes ? ' · ' : ''}` : ''}
                                {tx.notes || (!pName ? '-' : '')}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Nested Edit Log Entry Modal */}
      {editingLog && (
        <div className="fixed inset-0 z-[60] bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl w-full max-w-lg max-h-[90dvh] overflow-y-auto shadow-2xl border border-stone-200">
            <div className="sticky top-0 bg-white z-10 flex items-center justify-between px-5 py-4 border-b border-stone-200">
              <div>
                <h3 className="text-base sm:text-lg font-bold text-stone-800">
                  {language === 'ne' ? 'इतिहास विवरण सच्याउनुहोस्' : 'Edit History Entry'}
                </h3>
                <p className="text-xs text-stone-500 mt-0.5">
                  {editingLog.batchName} ·{' '}
                  {editingLog.eventType === 'INITIAL'
                    ? language === 'ne'
                      ? 'प्रारम्भिक खरिद'
                      : 'Initial Purchase'
                    : editingLog.eventType === 'MORTALITY'
                    ? language === 'ne'
                      ? 'मृत्यु विवरण'
                      : 'Mortality'
                    : editingLog.eventType === 'ADDITION'
                    ? language === 'ne'
                      ? 'थप खरिद'
                      : 'Added Stock'
                    : language === 'ne'
                    ? 'बिक्री विवरण'
                    : 'Sale'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingLog(null)}
                className="p-1.5 text-stone-400 hover:text-stone-600 hover:bg-stone-100 rounded-lg"
              >
                <X size={19} />
              </button>
            </div>

            <form onSubmit={handleEditSubmit} className="p-5 space-y-4">
              {editError && (
                <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-sm rounded-xl flex items-center gap-2">
                  <AlertCircle size={16} className="shrink-0" />
                  <span>{editError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-stone-600 mb-1.5">
                    {language === 'ne' ? 'संख्या' : 'Quantity'} *
                  </label>
                  <input
                    type="number"
                    min={editingLog.eventType === 'INITIAL' ? 0 : 1}
                    required
                    value={editQty}
                    onChange={(e) => setEditQty(e.target.value)}
                    className="w-full px-3.5 py-2.5 border border-stone-200 rounded-xl text-sm font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-600 mb-1.5">
                    {t.date || 'Date (B.S.)'} *
                  </label>
                  <NepaliDatePicker value={editDateBS} onChange={(d) => setEditDateBS(d)} />
                </div>
              </div>

              {editingLog.eventType === 'MORTALITY' ? (
                <div>
                  <label className="block text-xs font-semibold text-stone-600 mb-1.5">
                    {t.causeNotes || 'Cause / Notes'}
                  </label>
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {mortalityQuickReasons.map((reason) => (
                      <button
                        type="button"
                        key={reason}
                        onClick={() => setEditNotes(reason)}
                        className={`px-2.5 py-1 rounded-lg text-xs border transition-colors ${
                          editNotes === reason
                            ? 'bg-rose-600 text-white border-rose-600'
                            : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                        }`}
                      >
                        {reason}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                    placeholder={
                      language === 'ne' ? 'मृत्युको कारण लेख्नुहोस्...' : 'Enter cause or remarks...'
                    }
                    className="w-full px-3.5 py-2 border border-stone-200 rounded-xl text-sm"
                  />
                </div>
              ) : (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-stone-600 mb-1.5">
                      {editingLog.eventType === 'SALE'
                        ? language === 'ne'
                          ? 'क्रेता / ग्राहक (Buyer)'
                          : 'Buyer / Customer'
                        : t.purchasedFromSupplier || 'Supplier'}
                      {editingLog.eventType === 'SALE' && editHasLinkedTx && editRemNum > 0 && (
                        <span className="text-rose-600 ml-1">*</span>
                      )}
                    </label>
                    <select
                      value={editPartyId}
                      onChange={(e) => {
                        const list = editingLog.eventType === 'SALE' ? buyers : suppliers;
                        const found = list.find((p) => p.id === e.target.value);
                        setEditPartyId(e.target.value);
                        setEditPartyName(found ? found.name : '');
                      }}
                      className="w-full px-3 py-2.5 border border-stone-200 rounded-xl text-sm bg-white"
                    >
                      <option value="">
                        {language === 'ne'
                          ? '-- क्रेता / पार्टी छान्नुहोस् --'
                          : '-- Select Party (Optional) --'}
                      </option>
                      {(editingLog.eventType === 'SALE' ? buyers : suppliers).map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                          {p.phone ? ` (${p.phone})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  {editingLog.eventType === 'SALE' ? (
                    <div className="space-y-2">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-stone-600 mb-1.5">
                          {language === 'ne' ? 'जम्मा रकम (रु.)' : 'Total Amount (Rs.)'}
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={editAmount}
                          onChange={(e) => setEditAmount(e.target.value)}
                          className="w-full px-3 py-2.5 border border-stone-200 rounded-xl text-sm font-bold tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-emerald-700 mb-1.5">
                          {language === 'ne' ? 'प्राप्त रकम (रु.)' : 'Received (Rs.)'}
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={editReceivedAmount}
                          onChange={(e) => setEditReceivedAmount(e.target.value)}
                          className="w-full px-3 py-2.5 border border-emerald-200 bg-emerald-50/40 rounded-xl text-sm font-bold text-emerald-800 tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-rose-700 mb-1.5">
                          {language === 'ne' ? 'बाँकी रकम (उधारो)' : 'Remaining (Due)'}
                        </label>
                        <div
                          className={`w-full px-3 py-2.5 border rounded-xl text-sm font-extrabold tabular-nums ${
                            editRemNum > 0
                              ? 'border-rose-200 bg-rose-50 text-rose-700'
                              : 'border-stone-200 bg-stone-50 text-stone-500'
                          }`}
                        >
                          Rs. {editRemNum.toLocaleString()}
                        </div>
                      </div>
                    </div>
                    {(effectiveSalePayments?.get(editingLog.id)?.settledViaKhata || 0) > 0 && (
                      <p className="text-[11px] text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5">
                        {language === 'ne'
                          ? `नोट: क्रेताको खाताबाट पछि प्राप्त ${formatCurrency(effectiveSalePayments?.get(editingLog.id)?.settledViaKhata || 0)} रकम इतिहास तालिकामा स्वतः जोडिएको छ।`
                          : `Note: ${formatCurrency(effectiveSalePayments?.get(editingLog.id)?.settledViaKhata || 0)} received later via Buyer Khata is automatically reflected in the history table.`}
                      </p>
                    )}
                    </div>
                  ) : (
                    <div>
                      <label className="block text-xs font-semibold text-stone-600 mb-1.5">
                        {language === 'ne' ? 'जम्मा खर्च रकम (रु.)' : 'Purchase Cost (Rs.)'}
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={editAmount}
                        onChange={(e) => setEditAmount(e.target.value)}
                        className="w-full px-3.5 py-2.5 border border-stone-200 rounded-xl text-sm font-bold tabular-nums"
                      />
                    </div>
                  )}

                  {editingLog.eventType === 'SALE' && !editHasLinkedTx && (
                    <label className="flex items-start gap-2 p-2.5 rounded-xl bg-amber-50 border border-amber-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editSyncToLedger}
                        onChange={(e) => setEditSyncToLedger(e.target.checked)}
                        className="mt-0.5 rounded border-amber-400 text-emerald-600 focus:ring-emerald-500"
                      />
                      <span className="text-xs text-amber-900 font-medium">
                        {language === 'ne'
                          ? 'प्राप्त रकम कारोबार/आम्दानी र बाँकी रकम क्रेताको खातामा (लिन बाँकी) जोड्नुहोस्'
                          : 'Also sync received amount to Transactions/Income & remaining due to Buyer Khata'}
                      </span>
                    </label>
                  )}

                  {editWillShowAccount && (
                      <div className="p-3 bg-stone-50 border border-stone-200 rounded-xl space-y-2">
                        <div className="text-xs font-bold text-stone-700">
                          {editingLog.eventType === 'SALE'
                            ? language === 'ne'
                              ? `प्राप्त रकम (Rs. ${editRecNum.toLocaleString()}) जम्मा हुने खाता:`
                              : `Account for Received Amount (Rs. ${editRecNum.toLocaleString()}):`
                            : language === 'ne'
                            ? 'भुक्तानी खाता:'
                            : 'Payment Account:'}
                        </div>
                        <div className="grid grid-cols-3 gap-1.5">
                          {(['CASH', 'BANK', 'WALLET'] as const).map((pm) => (
                            <button
                              type="button"
                              key={pm}
                              onClick={() => {
                                const nextMatch = activeAccounts.find((a) => a.type === pm);
                                setEditPaymentMethod(pm);
                                setEditAccountId(nextMatch?.id || '');
                              }}
                              className={`py-1.5 px-2 rounded-lg text-xs font-semibold border ${
                                editPaymentMethod === pm
                                  ? 'bg-blue-600 text-white border-blue-600'
                                  : 'bg-white text-stone-600 border-stone-200'
                              }`}
                            >
                              {pm === 'CASH'
                                ? t.cash || 'Cash'
                                : pm === 'BANK'
                                ? t.bank || 'Bank'
                                : t.wallet || 'Wallet'}
                            </button>
                          ))}
                        </div>
                        {matchingEditAccounts.length > 0 && (
                          <select
                            value={editAccountId || matchingEditAccounts[0].id}
                            onChange={(e) => setEditAccountId(e.target.value)}
                            className="w-full px-3 py-2 bg-white border border-stone-200 rounded-lg text-xs font-medium"
                          >
                            {matchingEditAccounts.map((acc) => (
                              <option key={acc.id} value={acc.id}>
                                {acc.name} — Rs. {(Number(acc.currentBalance) || 0).toLocaleString()}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    )}

                  <div>
                    <label className="block text-xs font-semibold text-stone-600 mb-1.5">
                      {t.notes || 'Notes'}
                    </label>
                    <input
                      type="text"
                      value={editNotes}
                      onChange={(e) => setEditNotes(e.target.value)}
                      placeholder={
                        language === 'ne' ? 'थप विवरण / कैफियत...' : 'Remarks or notes...'
                      }
                      className="w-full px-3.5 py-2 border border-stone-200 rounded-xl text-sm"
                    />
                  </div>
                </>
              )}

              <div className="flex justify-end gap-2.5 pt-2 border-t border-stone-100">
                <button
                  type="button"
                  onClick={() => setEditingLog(null)}
                  className="px-4 py-2 rounded-xl border border-stone-200 text-stone-600 font-semibold text-sm hover:bg-stone-50"
                >
                  {t.cancel || 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={isSavingEdit}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm disabled:opacity-50"
                >
                  {isSavingEdit ? (
                    <Loader2 size={15} className="animate-spin" />
                  ) : (
                    <Save size={15} />
                  )}
                  <span>
                    {isSavingEdit
                      ? t.saving || 'Saving...'
                      : language === 'ne'
                      ? 'परिवर्तन सेभ गर्नुहोस्'
                      : 'Save Changes'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 4: Delete Batch Confirmation */}
      {deleteTargetBatch && (
        <div className="fixed inset-0 z-50 bg-stone-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-sm p-6 shadow-2xl border border-stone-200 space-y-4">
            <h3 className="text-lg font-bold text-stone-800">
              {language === 'ne' ? 'ब्याच मेटाउने?' : 'Delete Batch?'}
            </h3>
            <p className="text-sm text-stone-600">
              {language === 'ne'
                ? `के तपाईं "${deleteTargetBatch.batchName}" ब्याच र यसका मृत्यु/बिक्री रेकर्डहरू स्थायी रूपमा मेटाउन चाहनुहुन्छ?`
                : `Are you sure you want to permanently delete "${deleteTargetBatch.batchName}" and its stock event logs?`}
            </p>
            <div className="flex justify-end gap-3 pt-2">
              <button
                onClick={() => setDeleteTargetBatch(null)}
                className="px-4 py-2 rounded-xl border border-stone-200 text-stone-600 font-semibold text-sm"
              >
                {t.cancel || 'Cancel'}
              </button>
              <button
                onClick={onConfirmDeleteBatch}
                disabled={isDeletingBatch}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold text-sm disabled:opacity-50"
              >
                {t.delete || 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
