import { useMemo } from 'react';
import { BookOpen, Loader2, Edit2, Trash2, ArrowDownRight } from 'lucide-react';
import { Party, Transaction } from '../../types';
import { getTxPartyDelta, getSupplierNetDelta, splitSupplierNet } from '../../lib/firestoreAtomic';

interface PartyKhataLedgerTableProps {
  party: Party;
  isBuyer: boolean;
  transactions: Transaction[];
  loading: boolean;
  getDisplayCategory: (tx: Transaction) => string;
  getDisplayNotes: (tx: Transaction) => string;
  formatDate: (dateBS: string) => string;
  formatCurrency: (val: number) => string;
  onStartEditTx: (tx: Transaction) => void;
  onQuickApplyToDue?: (tx: Transaction) => void;
  onRequestDeleteTx: (tx: Transaction) => void;
  deleteTargetTx: Transaction | null;
  setDeleteTargetTx: (tx: Transaction | null) => void;
  isSubmitting: boolean;
  onConfirmDeleteTx: () => void;
  language: 'en' | 'ne';
  t: any;
}

interface RowMeta {
  runningPending: number;
  runningAdvance: number;
  effectKey: 'ADD_DUE' | 'REDUCE_DUE' | 'NONE' | 'SUPPLIER_ADVANCE_ADD' | 'SUPPLIER_ADVANCE_USE' | 'SUPPLIER_ADVANCE_REFUND';
}

export default function PartyKhataLedgerTable({
  party,
  isBuyer,
  transactions,
  loading,
  getDisplayCategory,
  getDisplayNotes,
  formatDate,
  formatCurrency,
  onStartEditTx,
  onQuickApplyToDue,
  onRequestDeleteTx,
  deleteTargetTx,
  setDeleteTargetTx,
  isSubmitting,
  onConfirmDeleteTx,
  language,
  t,
}: PartyKhataLedgerTableProps) {
  // Compute chronological running balance (transactions arrive sorted DESC — newest first)
  const rowMetaMap = useMemo(() => {
    const map = new Map<string, RowMeta>();
    let runBuyerPending = Number(party.initialBalance) || 0;
    let runSupplierNet = -(Number(party.initialBalance) || 0);

    for (let i = transactions.length - 1; i >= 0; i--) {
      const tx = transactions[i];
      let effectKey: RowMeta['effectKey'] = 'REDUCE_DUE';

      if (tx.partyBalanceEffect === 'SUPPLIER_ADVANCE_ADD') {
        effectKey = 'SUPPLIER_ADVANCE_ADD';
      } else if (tx.partyBalanceEffect === 'SUPPLIER_ADVANCE_SETTLE') {
        effectKey = tx.type === 'INCOME' ? 'SUPPLIER_ADVANCE_REFUND' : 'SUPPLIER_ADVANCE_USE';
      } else if (tx.partyBalanceEffect === 'NONE') {
        effectKey = 'NONE';
      } else if (tx.partyBalanceEffect === 'ADD_DUE' || (!tx.partyBalanceEffect && tx.paymentMethod === 'CREDIT')) {
        effectKey = 'ADD_DUE';
      } else if (tx.paymentMethod === 'ADVANCE') {
        effectKey = 'SUPPLIER_ADVANCE_USE';
      } else {
        effectKey = 'REDUCE_DUE';
      }

      const key = tx.id || String(i);
      if (isBuyer) {
        runBuyerPending = Math.max(0, runBuyerPending + getTxPartyDelta(tx));
        map.set(key, {
          runningPending: runBuyerPending,
          runningAdvance: 0,
          effectKey,
        });
      } else {
        runSupplierNet += getSupplierNetDelta(tx);
        const split = splitSupplierNet(runSupplierNet);
        map.set(key, {
          runningPending: split.pendingBalance,
          runningAdvance: split.advanceBalance,
          effectKey,
        });
      }
    }
    return map;
  }, [transactions, party.initialBalance, isBuyer]);

  const getEffectBadge = (effectKey: RowMeta['effectKey']) => {
    switch (effectKey) {
      case 'ADD_DUE':
        return {
          text: language === 'ne' ? 'उधारो बिल' : 'Credit Bill',
          cls: 'bg-amber-100 text-amber-900 border-amber-300',
        };
      case 'REDUCE_DUE':
        return {
          text: isBuyer
            ? language === 'ne' ? 'प्राप्त -' : 'Paid -'
            : language === 'ne' ? 'भुक्तानी +' : 'Paid +',
          cls: isBuyer
            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
            : 'bg-emerald-50 text-emerald-800 border-emerald-300',
        };
      case 'SUPPLIER_ADVANCE_ADD':
        return {
          text: language === 'ne' ? 'पेश्की दिएको' : 'Advance Given',
          cls: 'bg-sky-100 text-sky-900 border-sky-300',
        };
      case 'SUPPLIER_ADVANCE_USE':
        return {
          text: language === 'ne' ? 'पेश्कीबाट खरिद' : 'From Advance',
          cls: 'bg-indigo-100 text-indigo-900 border-indigo-300',
        };
      case 'SUPPLIER_ADVANCE_REFUND':
        return {
          text: language === 'ne' ? 'फिर्ता प्राप्त' : 'Refund Received',
          cls: 'bg-emerald-100 text-emerald-900 border-emerald-300',
        };
      default:
        return {
          text: language === 'ne' ? 'सीधा नगद (खाता बाहिर)' : 'Direct Cash (No Due Impact)',
          cls: 'bg-stone-100 text-stone-600 border-dashed border-stone-300',
        };
    }
  };

  const getMethodLabel = (method: string) => {
    if (language !== 'ne') return method;
    if (method === 'CREDIT') return 'उधारो';
    if (method === 'ADVANCE') return 'पेश्कीबाट';
    if (method === 'CASH') return 'नगद';
    if (method === 'BANK') return 'बैंक';
    if (method === 'WALLET') return 'वालेट';
    return method;
  };

  const getRunningLabel = (meta: RowMeta) => {
    if (isBuyer) {
      return {
        text: meta.runningPending > 0
          ? `${language === 'ne' ? 'बाँकी' : 'Due'}: ${formatCurrency(meta.runningPending)}`
          : language === 'ne' ? 'चुक्ता' : 'Settled',
        cls: meta.runningPending > 0 ? 'text-emerald-700' : 'text-stone-400',
      };
    }
    if (meta.runningAdvance > 0) {
      return {
        text: `${language === 'ne' ? 'फिर्ता लिन बाँकी' : 'Refund Due'}: ${formatCurrency(meta.runningAdvance)}`,
        cls: 'text-sky-700',
      };
    }
    if (meta.runningPending > 0) {
      return {
        text: `${language === 'ne' ? 'दिन बाँकी' : 'Payable'}: ${formatCurrency(meta.runningPending)}`,
        cls: 'text-rose-700',
      };
    }
    return {
      text: language === 'ne' ? 'चुक्ता' : 'Settled',
      cls: 'text-stone-400',
    };
  };

  return (
    <>
      <div className="p-3.5 sm:p-6">
        <h4 className="font-bold text-stone-800 text-sm mb-3 flex items-center justify-between gap-2">
          <span className="flex items-center space-x-2">
            <BookOpen size={16} className="text-stone-500 shrink-0" />
            <span>
              {language === 'ne' ? 'कारोबार इतिहास (Ledger)' : 'Transaction History'}
            </span>
          </span>
          <span className="text-xs text-stone-500 font-normal shrink-0">
            {transactions.length} {language === 'ne' ? 'रेकर्डहरू' : 'records'}
          </span>
        </h4>

        {party.initialBalance !== undefined && Number(party.initialBalance) !== 0 && (
          <div className="mb-3 px-3.5 py-2.5 rounded-xl bg-amber-50/70 border border-amber-200 flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-amber-950">
              {isBuyer
                ? language === 'ne' ? 'पुरानो सुरुवाती लिन बाँकी' : 'Opening Receivable'
                : language === 'ne' ? 'पुरानो सुरुवाती दिन बाँकी' : 'Opening Payable'}
              {party.initialBalanceDateBS ? ` · ${formatDate(party.initialBalanceDateBS)}` : ''}
            </span>
            <span className="font-bold text-amber-900 tabular-nums shrink-0">
              {formatCurrency(Number(party.initialBalance) || 0)}
            </span>
          </div>
        )}

        {loading ? (
          <div className="py-12 flex justify-center items-center text-stone-400 space-x-2">
            <Loader2 className="animate-spin" size={24} />
            <span className="text-sm">
              {language === 'ne' ? 'खाता लोड हुँदैछ...' : 'Loading Khata records...'}
            </span>
          </div>
        ) : transactions.length === 0 ? (
          <div className="py-12 text-center text-stone-400 bg-stone-50 rounded-2xl border border-dashed border-stone-200 text-sm">
            {language === 'ne'
              ? 'यस पार्टीसँग कुनै पनि कारोबार जोडिएको छैन।'
              : 'No transaction records linked to this party yet.'}
          </div>
        ) : (
          <>
            {/* ANDROID / MOBILE CARD LIST (zero horizontal scroll, nothing hidden) */}
            <div className="sm:hidden print:hidden space-y-2.5">
              {transactions.map((tx, idx) => {
                const isCredit = tx.paymentMethod === 'CREDIT';
                const isAdvancePay = tx.paymentMethod === 'ADVANCE';
                const isInflow = tx.type === 'INCOME';
                const displayNotes = getDisplayNotes(tx);
                const meta = rowMetaMap.get(tx.id || String(idx)) || {
                  runningPending: 0,
                  runningAdvance: 0,
                  effectKey: 'REDUCE_DUE' as const,
                };
                const badge = getEffectBadge(meta.effectKey);
                const running = getRunningLabel(meta);
                const isDirectCash = meta.effectKey === 'NONE';
                const canQuickReduce =
                  isDirectCash &&
                  !isCredit &&
                  !isAdvancePay &&
                  tx.type === (isBuyer ? 'INCOME' : 'EXPENSE') &&
                  Boolean(onQuickApplyToDue);

                return (
                  <div
                    key={tx.id || idx}
                    className={`rounded-2xl border p-3.5 space-y-2.5 shadow-2xs ${
                      isDirectCash
                        ? 'bg-stone-50/80 border-dashed border-stone-300'
                        : 'bg-white border-stone-200'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] font-bold text-stone-400 tabular-nums">
                            #{idx + 1}
                          </span>
                          <span className="text-[11px] font-semibold text-stone-600 tabular-nums">
                            {formatDate(tx.dateBS)}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                              isCredit
                                ? 'bg-amber-100 text-amber-800'
                                : isAdvancePay
                                ? 'bg-indigo-100 text-indigo-800'
                                : 'bg-stone-100 text-stone-700'
                            }`}
                          >
                            {getMethodLabel(tx.paymentMethod)}
                          </span>
                        </div>
                        <div className="font-bold text-stone-900 text-sm leading-snug">
                          {getDisplayCategory(tx)}
                        </div>
                        {displayNotes && (
                          <div className="text-xs text-stone-500 leading-snug break-words">
                            {displayNotes}
                          </div>
                        )}
                      </div>

                      <div className="text-right shrink-0">
                        <div
                          className={`text-sm font-extrabold tabular-nums whitespace-nowrap ${
                            isCredit
                              ? 'text-amber-700'
                              : isAdvancePay
                              ? 'text-indigo-700'
                              : isInflow
                              ? 'text-emerald-600'
                              : 'text-rose-600'
                          }`}
                        >
                          {isInflow ? '+ ' : '- '}
                          {formatCurrency(tx.amount)}
                        </div>
                        {!isDirectCash && (
                          <div className={`text-[10px] font-bold tabular-nums mt-0.5 whitespace-nowrap ${running.cls}`}>
                            {running.text}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-stone-100">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold border ${badge.cls}`}
                      >
                        {badge.text}
                      </span>

                      <div className="flex items-center gap-1.5">
                        {canQuickReduce && (
                          <button
                            type="button"
                            disabled={isSubmitting}
                            onClick={() => onQuickApplyToDue?.(tx)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300 text-[11px] font-bold disabled:opacity-50"
                          >
                            <ArrowDownRight size={13} />
                            <span>{language === 'ne' ? 'बाँकीमा घटाऊ' : 'Apply to Due'}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onStartEditTx(tx)}
                          className="p-2 rounded-lg text-stone-600 bg-stone-100 hover:bg-blue-50 hover:text-blue-600 active:scale-95 transition-colors"
                          title={t.edit || 'Edit'}
                        >
                          <Edit2 size={15} />
                        </button>
                        <button
                          type="button"
                          onClick={() => onRequestDeleteTx(tx)}
                          className="p-2 rounded-lg text-stone-600 bg-stone-100 hover:bg-rose-50 hover:text-rose-600 active:scale-95 transition-colors"
                          title={t.delete || 'Delete'}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* DESKTOP & PRINT TABLE */}
            <div className="hidden sm:block print:block overflow-x-auto rounded-2xl border border-stone-200">
              <table className="w-full text-left text-xs sm:text-sm border-collapse [&_th]:border [&_th]:border-stone-200 [&_td]:border [&_td]:border-stone-200">
                <thead>
                  <tr className="bg-stone-50 text-stone-600 font-semibold border-b border-stone-200">
                    <th className="px-2 py-2.5 w-px whitespace-nowrap text-center">#</th>
                    <th className="px-2.5 py-2.5 w-px whitespace-nowrap">{t.dateBS}</th>
                    <th className="p-3">{language === 'ne' ? 'विवरण र प्रभाव' : 'Description & Impact'}</th>
                    <th className="p-3 w-px whitespace-nowrap">{language === 'ne' ? 'माध्यम' : 'Method'}</th>
                    <th className="p-3 text-right w-px whitespace-nowrap">{language === 'ne' ? 'रकम र बाँकी' : 'Amount & Balance'}</th>
                    <th className="px-2.5 py-2.5 w-px whitespace-nowrap text-center print:hidden">
                      {t.actions}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 font-medium">
                  {transactions.map((tx, idx) => {
                    const isCredit = tx.paymentMethod === 'CREDIT';
                    const isAdvancePay = tx.paymentMethod === 'ADVANCE';
                    const isInflow = tx.type === 'INCOME';
                    const displayNotes = getDisplayNotes(tx);
                    const meta = rowMetaMap.get(tx.id || String(idx)) || {
                      runningPending: 0,
                      runningAdvance: 0,
                      effectKey: 'REDUCE_DUE' as const,
                    };
                    const badge = getEffectBadge(meta.effectKey);
                    const running = getRunningLabel(meta);
                    const isDirectCash = meta.effectKey === 'NONE';
                    const canQuickReduce =
                      isDirectCash &&
                      !isCredit &&
                      !isAdvancePay &&
                      tx.type === (isBuyer ? 'INCOME' : 'EXPENSE') &&
                      Boolean(onQuickApplyToDue);

                    return (
                      <tr
                        key={tx.id || idx}
                        className={`transition-colors ${
                          isDirectCash ? 'bg-stone-50/50 hover:bg-stone-50' : 'hover:bg-stone-50/80'
                        }`}
                      >
                        <td className="px-2 py-2.5 w-px whitespace-nowrap text-center text-stone-400 tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="px-2.5 py-2.5 w-px whitespace-nowrap text-stone-700 tabular-nums">
                          {formatDate(tx.dateBS)}
                        </td>
                        <td className="p-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold text-stone-900">
                              {getDisplayCategory(tx)}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${badge.cls}`}
                            >
                              {badge.text}
                            </span>
                            {canQuickReduce && (
                              <button
                                type="button"
                                disabled={isSubmitting}
                                onClick={() => onQuickApplyToDue?.(tx)}
                                className="print:hidden inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300 text-[10px] font-bold disabled:opacity-50"
                                title={
                                  language === 'ne'
                                    ? 'यो नगद भुक्तानीलाई खातामा मिलान गर्नुहोस्'
                                    : 'Apply this payment to Khata balance'
                                }
                              >
                                <ArrowDownRight size={11} />
                                <span>{language === 'ne' ? 'बाँकीमा घटाऊ' : 'Apply to Due'}</span>
                              </button>
                            )}
                          </div>
                          {displayNotes && (
                            <div className="text-[11px] text-stone-500 font-normal mt-0.5">
                              {displayNotes}
                            </div>
                          )}
                        </td>
                        <td className="p-3 w-px whitespace-nowrap">
                          <span
                            className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${
                              isCredit
                                ? 'bg-amber-100 text-amber-800'
                                : isAdvancePay
                                ? 'bg-indigo-100 text-indigo-800'
                                : 'bg-stone-100 text-stone-700'
                            }`}
                          >
                            {getMethodLabel(tx.paymentMethod)}
                          </span>
                        </td>
                        <td className="p-3 text-right tabular-nums whitespace-nowrap">
                          <div
                            className={`font-bold ${
                              isCredit
                                ? 'text-amber-700'
                                : isAdvancePay
                                ? 'text-indigo-700'
                                : isInflow
                                ? 'text-emerald-600'
                                : 'text-rose-600'
                            }`}
                          >
                            {isInflow ? '+ ' : '- '}
                            {formatCurrency(tx.amount)}
                          </div>
                          {!isDirectCash && (
                            <div className={`text-[10px] font-bold mt-0.5 ${running.cls}`}>
                              {running.text}
                            </div>
                          )}
                        </td>
                        <td className="px-2.5 py-2.5 w-px whitespace-nowrap text-center print:hidden">
                          <div className="inline-flex items-center space-x-1">
                            <button
                              type="button"
                              onClick={() => onStartEditTx(tx)}
                              className="p-1.5 text-stone-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                              title={t.edit || 'Edit'}
                            >
                              <Edit2 size={15} />
                            </button>
                            <button
                              type="button"
                              onClick={() => onRequestDeleteTx(tx)}
                              className="p-1.5 text-stone-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                              title={t.delete || 'Delete'}
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Delete Confirmation Overlay */}
      {deleteTargetTx && (
        <div className="fixed inset-0 bg-stone-900/60 flex items-center justify-center p-4 z-[60]">
          <div className="bg-white rounded-2xl max-w-sm w-full p-5 shadow-2xl border border-stone-200 space-y-4">
            <div className="flex items-center gap-3 text-rose-700">
              <div className="p-2 rounded-xl bg-rose-100">
                <Trash2 size={18} />
              </div>
              <h4 className="font-bold text-stone-900">{t.delete}</h4>
            </div>
            <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">
              {language === 'ne'
                ? 'के तपाईं यो कारोबार मेटाउन चाहनुहुन्छ? यसले सम्बन्धित खाता र पार्टीको बाँकी हिसाब स्वतः सच्याउनेछ।'
                : 'Are you sure you want to delete this transaction? This will automatically adjust the linked account and party balance.'}
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setDeleteTargetTx(null)}
                className="px-4 py-2.5 sm:py-2 rounded-xl text-xs sm:text-sm font-medium text-stone-600 hover:bg-stone-100"
              >
                {t.cancel}
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={onConfirmDeleteTx}
                className="px-4 py-2.5 sm:py-2 rounded-xl text-xs sm:text-sm font-bold bg-rose-600 hover:bg-rose-700 text-white disabled:opacity-50"
              >
                {isSubmitting ? (language === 'ne' ? 'मेटाउँदै...' : 'Deleting...') : t.delete}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
