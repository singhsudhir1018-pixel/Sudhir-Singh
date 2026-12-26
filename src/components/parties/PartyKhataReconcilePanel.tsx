import { useState, useEffect } from 'react';
import { CheckCircle2, Link2, ArrowDownLeft, ArrowUpRight } from 'lucide-react';
import { Transaction } from '../../types';

interface PartyKhataReconcilePanelProps {
  isBuyer: boolean;
  reconcileTab: 'ADJUST' | 'LINK';
  setReconcileTab: (tab: 'ADJUST' | 'LINK') => void;
  adjustedBalance: string;
  setAdjustedBalance: (val: string) => void;
  pendingBal: number;
  advanceBal?: number;
  linkSearch: string;
  setLinkSearch: (val: string) => void;
  candidateUnlinked: Transaction[];
  isSubmitting: boolean;
  submitError: string | null;
  onDirectBalanceAdjust: (targetPending: number, targetAdvance?: number) => void;
  onLinkExistingTx: (tx: Transaction) => void;
  getDisplayCategory: (tx: Transaction) => string;
  getDisplayNotes: (tx: Transaction) => string;
  formatDate: (dateBS: string) => string;
  formatCurrency: (val: number) => string;
  language: 'en' | 'ne';
}

export default function PartyKhataReconcilePanel({
  isBuyer,
  reconcileTab,
  setReconcileTab,
  adjustedBalance,
  setAdjustedBalance,
  pendingBal,
  advanceBal = 0,
  linkSearch,
  setLinkSearch,
  candidateUnlinked,
  isSubmitting,
  submitError,
  onDirectBalanceAdjust,
  onLinkExistingTx,
  getDisplayCategory,
  getDisplayNotes,
  formatDate,
  formatCurrency,
  language,
}: PartyKhataReconcilePanelProps) {
  // Simple final-truth mode for suppliers so users never have to juggle both fields at once
  const [finalDirection, setFinalDirection] = useState<'PAYABLE' | 'REFUND' | 'SETTLED'>(() => {
    if (!isBuyer) {
      if (advanceBal > 0 && pendingBal <= 0) return 'REFUND';
      if (pendingBal <= 0 && advanceBal <= 0) return 'SETTLED';
      if (advanceBal > pendingBal) return 'REFUND';
    }
    return pendingBal > 0 ? 'PAYABLE' : 'SETTLED';
  });

  useEffect(() => {
    if (!isBuyer) {
      if (advanceBal > 0 && pendingBal <= 0) {
        setFinalDirection('REFUND');
        setAdjustedBalance(String(advanceBal));
      } else if (pendingBal > 0 && advanceBal <= 0) {
        setFinalDirection('PAYABLE');
        setAdjustedBalance(String(pendingBal));
      } else if (pendingBal <= 0 && advanceBal <= 0) {
        setFinalDirection('SETTLED');
        setAdjustedBalance('0');
      }
    }
  }, [isBuyer, pendingBal, advanceBal]);

  const handleApplySupplierFinal = () => {
    const val = Math.max(0, parseFloat(adjustedBalance) || 0);
    if (finalDirection === 'SETTLED') {
      onDirectBalanceAdjust(0, 0);
    } else if (finalDirection === 'REFUND') {
      onDirectBalanceAdjust(0, val);
    } else {
      onDirectBalanceAdjust(val, 0);
    }
  };

  return (
    <div className="p-4 sm:p-5 bg-amber-50/60 border-b border-amber-200 animate-in slide-in-from-top-2 duration-200 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="text-xs font-bold text-amber-950">
          {language === 'ne'
            ? 'अन्तिम हिसाब मिलान (दोहोरो आम्दानी/खर्च नबनाई)'
            : 'Reconcile Final Balance (No duplicate entry)'}
        </div>
        <div className="grid grid-cols-2 sm:flex bg-white p-0.5 rounded-xl border border-amber-200 shrink-0">
          <button
            type="button"
            onClick={() => setReconcileTab('ADJUST')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
              reconcileTab === 'ADJUST'
                ? 'bg-amber-500 text-stone-950'
                : 'text-stone-600 hover:bg-stone-50'
            }`}
          >
            {language === 'ne' ? 'सीधै मिलाउनुहोस्' : 'Set Final'}
          </button>
          <button
            type="button"
            onClick={() => setReconcileTab('LINK')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
              reconcileTab === 'LINK'
                ? 'bg-amber-500 text-stone-950'
                : 'text-stone-600 hover:bg-stone-50'
            }`}
          >
            {language === 'ne'
              ? `कारोबार जोड्नु (${candidateUnlinked.length})`
              : `Link (${candidateUnlinked.length})`}
          </button>
        </div>
      </div>

      {submitError && (
        <div className="p-2.5 bg-rose-100 border border-rose-200 text-rose-800 text-xs rounded-xl">
          {submitError}
        </div>
      )}

      {reconcileTab === 'ADJUST' ? (
        isBuyer ? (
          <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-2.5">
            <div className="flex-1">
              <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                {language === 'ne'
                  ? 'सही लिन बाँकी रकम (Rs.) — चुक्ता भए 0'
                  : 'Correct Receivable Balance (0 if settled)'}
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={adjustedBalance}
                onChange={(e) => setAdjustedBalance(e.target.value)}
                className="w-full px-3 py-2.5 sm:py-2 bg-white border border-stone-300 rounded-xl text-base sm:text-sm font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-amber-500/40"
              />
            </div>
            <div className="grid grid-cols-2 sm:flex gap-2">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => onDirectBalanceAdjust(Math.max(0, parseFloat(adjustedBalance) || 0))}
                className="px-4 py-2.5 sm:py-2 bg-stone-800 hover:bg-stone-900 text-white font-bold rounded-xl text-xs sm:text-sm transition-colors disabled:opacity-50"
              >
                {language === 'ne' ? 'अपडेट गर्नुहोस्' : 'Update'}
              </button>
              {pendingBal !== 0 && (
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => onDirectBalanceAdjust(0)}
                  className="px-4 py-2.5 sm:py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
                >
                  <CheckCircle2 size={15} />
                  <span>{language === 'ne' ? 'चुक्ता (Rs. 0)' : 'Settled (0)'}</span>
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="text-[11px] text-amber-950/90 leading-relaxed">
              {language === 'ne'
                ? 'अन्तिम वास्तविक स्थिति छान्नुहोस् — पुरानो दिन बाँकी वा पेश्की/फिर्ता लिन बाँकी एकै क्लिकमा सफासँग मिलान हुनेछ।'
                : 'Pick the true final status — sets either Payable or Refund Receivable cleanly with zero duplicate entries.'}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => {
                  setFinalDirection('PAYABLE');
                  setAdjustedBalance(String(Math.max(0, pendingBal - advanceBal) || pendingBal || 0));
                }}
                className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border text-xs font-bold transition-colors ${
                  finalDirection === 'PAYABLE'
                    ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                    : 'bg-white text-rose-800 border-rose-200 hover:bg-rose-50'
                }`}
              >
                <ArrowUpRight size={15} className="shrink-0" />
                <span>{language === 'ne' ? 'दिन बाँकी छ' : 'I Owe Supplier'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setFinalDirection('REFUND');
                  setAdjustedBalance(String(advanceBal > 0 ? advanceBal : Math.max(0, advanceBal - pendingBal)));
                }}
                className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border text-xs font-bold transition-colors ${
                  finalDirection === 'REFUND'
                    ? 'bg-sky-600 text-white border-sky-600 shadow-xs'
                    : 'bg-white text-sky-800 border-sky-200 hover:bg-sky-50'
                }`}
              >
                <ArrowDownLeft size={15} className="shrink-0" />
                <span>{language === 'ne' ? 'फिर्ता लिन बाँकी छ' : 'Supplier Owes Me'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setFinalDirection('SETTLED');
                  setAdjustedBalance('0');
                }}
                className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border text-xs font-bold transition-colors ${
                  finalDirection === 'SETTLED'
                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                    : 'bg-white text-emerald-800 border-emerald-200 hover:bg-emerald-50'
                }`}
              >
                <CheckCircle2 size={15} className="shrink-0" />
                <span>{language === 'ne' ? 'हिसाब चुक्ता (0)' : 'Settled (Rs. 0)'}</span>
              </button>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-2.5">
              {finalDirection !== 'SETTLED' && (
                <div className="flex-1">
                  <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                    {finalDirection === 'REFUND'
                      ? language === 'ne'
                        ? 'आपूर्तिकर्ताबाट फिर्ता लिनुपर्ने रकम (Rs.)'
                        : 'Amount Supplier Owes / Advance (Rs.)'
                      : language === 'ne'
                      ? 'आपूर्तिकर्तालाई दिन बाँकी रकम (Rs.)'
                      : 'Amount You Owe Supplier (Rs.)'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={adjustedBalance}
                    onChange={(e) => setAdjustedBalance(e.target.value)}
                    placeholder="0"
                    className="w-full px-3 py-2.5 sm:py-2 bg-white border border-stone-300 rounded-xl text-base sm:text-sm font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-amber-500/40"
                  />
                </div>
              )}
              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleApplySupplierFinal}
                className={`px-5 py-2.5 sm:py-2 text-white font-bold rounded-xl text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50 ${
                  finalDirection === 'SETTLED'
                    ? 'bg-emerald-600 hover:bg-emerald-700 w-full sm:w-auto'
                    : finalDirection === 'REFUND'
                    ? 'bg-sky-600 hover:bg-sky-700'
                    : 'bg-rose-600 hover:bg-rose-700'
                }`}
              >
                <CheckCircle2 size={15} />
                <span>
                  {language === 'ne' ? 'अन्तिम हिसाब सेभ गर्नुहोस्' : 'Save Final Balance'}
                </span>
              </button>
            </div>
          </div>
        )
      ) : (
        <div className="bg-white p-3 rounded-xl border border-amber-200/80 space-y-2.5">
          <input
            type="text"
            placeholder={
              language === 'ne'
                ? 'रकम, शीर्षक वा कैफियत खोज्नुहोस्...'
                : 'Search by amount, category or notes...'
            }
            value={linkSearch}
            onChange={(e) => setLinkSearch(e.target.value)}
            className="w-full px-3 py-2 border border-stone-200 rounded-xl text-base sm:text-xs focus:outline-none focus:ring-2 focus:ring-amber-500/40"
          />
          <div className="max-h-48 overflow-y-auto divide-y divide-stone-100">
            {candidateUnlinked.length === 0 ? (
              <p className="text-xs text-stone-400 text-center py-4">
                {language === 'ne' ? 'नजोडिएको कारोबार छैन।' : 'No unlinked transactions found.'}
              </p>
            ) : (
              candidateUnlinked.slice(0, 20).map((tx) => (
                <div key={tx.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <div className="font-semibold text-stone-800 truncate">
                      {getDisplayCategory(tx)} — {formatCurrency(tx.amount)}
                    </div>
                    <div className="text-[11px] text-stone-500 truncate">
                      {formatDate(tx.dateBS)} · {tx.paymentMethod}{' '}
                      {getDisplayNotes(tx) ? `· ${getDisplayNotes(tx)}` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => onLinkExistingTx(tx)}
                    className="shrink-0 px-3 py-2 sm:py-1.5 bg-amber-500 hover:bg-amber-600 text-stone-950 font-bold rounded-lg inline-flex items-center gap-1 disabled:opacity-50"
                  >
                    <Link2 size={13} />
                    <span>{language === 'ne' ? 'जोड्नुहोस्' : 'Link'}</span>
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
