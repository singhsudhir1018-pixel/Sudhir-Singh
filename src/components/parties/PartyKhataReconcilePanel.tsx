import { CheckCircle2, Link2, AlertCircle } from 'lucide-react';
import { Transaction } from '../../types';

interface PartyKhataReconcilePanelProps {
  reconcileTab: 'ADJUST' | 'LINK';
  setReconcileTab: (tab: 'ADJUST' | 'LINK') => void;
  adjustedBalance: string;
  setAdjustedBalance: (val: string) => void;
  pendingBal: number;
  linkSearch: string;
  setLinkSearch: (val: string) => void;
  candidateUnlinked: Transaction[];
  isSubmitting: boolean;
  submitError: string | null;
  onDirectBalanceAdjust: (targetBalance: number) => void;
  onLinkExistingTx: (tx: Transaction) => void;
  getDisplayCategory: (tx: Transaction) => string;
  getDisplayNotes: (tx: Transaction) => string;
  formatDate: (dateBS: string) => string;
  formatCurrency: (val: number) => string;
  language: 'en' | 'ne';
}

export default function PartyKhataReconcilePanel({
  reconcileTab,
  setReconcileTab,
  adjustedBalance,
  setAdjustedBalance,
  pendingBal,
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
  return (
    <div className="p-5 sm:p-6 bg-amber-50/60 border-b border-amber-200 animate-in slide-in-from-top-3 duration-200 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-start space-x-2">
          <AlertCircle size={18} className="text-amber-700 shrink-0 mt-0.5" />
          <div>
            <h4 className="font-bold text-amber-950 text-sm">
              {language === 'ne'
                ? 'पहिले नै तिरिसकेको हिसाब मिलान गर्नुहोस्'
                : 'Reconcile Already-Paid Balance'}
            </h4>
            <p className="text-[11px] text-amber-900/80">
              {language === 'ne'
                ? 'यदि तपाईंले कारोबारमा पहिले नै खर्च/भुक्तानी लेखिसक्नुभएको छ भने दोहोरो खर्च नबढाई यहाँबाट बाँकी रकम मिलाउनुहोस्।'
                : 'Use this when payment was already recorded elsewhere so your cash & total expenses are not double-counted.'}
            </p>
          </div>
        </div>
        <div className="flex bg-white p-1 rounded-xl border border-amber-200 shrink-0">
          <button
            type="button"
            onClick={() => setReconcileTab('ADJUST')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
              reconcileTab === 'ADJUST'
                ? 'bg-amber-500 text-stone-950'
                : 'text-stone-600 hover:bg-stone-50'
            }`}
          >
            {language === 'ne' ? 'सीधै चुक्ता / सच्याउनुहोस्' : 'Adjust Balance'}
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
              ? `कारोबार जोड्नुहोस् (${candidateUnlinked.length})`
              : `Link Tx (${candidateUnlinked.length})`}
          </button>
        </div>
      </div>

      {submitError && (
        <div className="p-3 bg-rose-100 border border-rose-200 text-rose-800 text-xs rounded-xl">
          {submitError}
        </div>
      )}

      {reconcileTab === 'ADJUST' ? (
        <div className="bg-white p-4 rounded-2xl border border-amber-200/80 flex flex-col sm:flex-row items-stretch sm:items-end gap-3">
          <div className="flex-1">
            <label className="block text-xs font-semibold text-stone-700 mb-1">
              {language === 'ne'
                ? 'नयाँ बाँकी रकम (Rs.) — पूर्ण चुक्ताका लागि 0 राख्नुहोस्'
                : 'New Pending Balance (Rs.) — Set 0 if fully paid'}
            </label>
            <input
              type="number"
              step="any"
              value={adjustedBalance}
              onChange={(e) => setAdjustedBalance(e.target.value)}
              className="w-full px-3 py-2 border border-stone-300 rounded-xl text-sm font-bold focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => onDirectBalanceAdjust(parseFloat(adjustedBalance) || 0)}
            className="px-4 py-2 bg-stone-800 hover:bg-stone-900 text-white font-bold rounded-xl text-xs sm:text-sm transition-colors disabled:opacity-50"
          >
            {language === 'ne' ? 'बाँकी रकम सुरक्षित गर्नुहोस्' : 'Update Balance'}
          </button>
          {pendingBal !== 0 && (
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => onDirectBalanceAdjust(0)}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs sm:text-sm flex items-center justify-center space-x-1.5 transition-colors disabled:opacity-50"
            >
              <CheckCircle2 size={16} />
              <span>{language === 'ne' ? 'पूर्ण चुक्ता (Rs. 0)' : 'Mark Paid (Rs. 0)'}</span>
            </button>
          )}
        </div>
      ) : (
        <div className="bg-white p-4 rounded-2xl border border-amber-200/80 space-y-3">
          <input
            type="text"
            placeholder={
              language === 'ne'
                ? 'कारोबार खोज्नुहोस् (रकम, शीर्षक वा कैफियत)...'
                : 'Search unlinked transactions by amount, category or notes...'
            }
            value={linkSearch}
            onChange={(e) => setLinkSearch(e.target.value)}
            className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-amber-500"
          />
          <div className="max-h-44 overflow-y-auto divide-y divide-stone-100">
            {candidateUnlinked.length === 0 ? (
              <p className="text-xs text-stone-400 text-center py-4">
                {language === 'ne'
                  ? 'कुनै नजोडिएको कारोबार फेला परेन।'
                  : 'No unlinked matching transactions found.'}
              </p>
            ) : (
              candidateUnlinked.slice(0, 20).map((tx) => (
                <div key={tx.id} className="py-2 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <div className="font-bold text-stone-800 truncate">
                      {getDisplayCategory(tx)} — {formatCurrency(tx.amount)}
                    </div>
                    <div className="text-[11px] text-stone-500 truncate">
                      {formatDate(tx.dateBS)} • {tx.paymentMethod}{' '}
                      {getDisplayNotes(tx) ? `• ${getDisplayNotes(tx)}` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => onLinkExistingTx(tx)}
                    className="shrink-0 px-3 py-1.5 bg-amber-500 hover:bg-amber-600 text-stone-950 font-bold rounded-lg flex items-center space-x-1 transition-colors disabled:opacity-50"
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
