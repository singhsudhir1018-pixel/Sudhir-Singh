import { BookOpen, Loader2, Edit2, Trash2 } from 'lucide-react';
import { Party, Transaction } from '../../types';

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
  onRequestDeleteTx: (tx: Transaction) => void;
  deleteTargetTx: Transaction | null;
  setDeleteTargetTx: (tx: Transaction | null) => void;
  isSubmitting: boolean;
  onConfirmDeleteTx: () => void;
  language: 'en' | 'ne';
  t: any;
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
  onRequestDeleteTx,
  deleteTargetTx,
  setDeleteTargetTx,
  isSubmitting,
  onConfirmDeleteTx,
  language,
  t,
}: PartyKhataLedgerTableProps) {
  return (
    <>
      {/* Khata Ledger Statements Table */}
      <div className="p-4 sm:p-6">
        <h4 className="font-bold text-stone-800 text-sm mb-3 flex items-center justify-between">
          <span className="flex items-center space-x-2">
            <BookOpen size={16} className="text-stone-500" />
            <span>
              {language === 'ne' ? 'कारोबार इतिहास (Ledger Entries)' : 'Transaction History'}
            </span>
          </span>
          <span className="text-xs text-stone-500 font-normal">
            {transactions.length} {language === 'ne' ? 'रेकर्डहरू' : 'records found'}
          </span>
        </h4>

        {(party.balanceCategory ||
          party.balanceSubCategory ||
          party.balanceReason ||
          (party.initialBalance !== undefined && party.initialBalance !== 0)) && (
          <div className="mb-4 p-3.5 rounded-2xl bg-amber-50/80 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <div className="space-y-0.5">
              <span className="font-bold text-amber-950 block">
                {isBuyer
                  ? language === 'ne'
                    ? 'सुरुवाती लिन बाँकी उधारो विवरण'
                    : 'Opening Receivable Details'
                  : language === 'ne'
                  ? 'सुरुवाती तिर्न बाँकी उधारो विवरण'
                  : 'Opening Payable Details'}
              </span>
              {(party.balanceCategory || party.balanceSubCategory) && (
                <p className="font-semibold text-stone-800">
                  {language === 'ne' ? 'वर्ग: ' : 'Category: '}
                  {party.balanceSubCategory
                    ? `${party.balanceCategory} › ${party.balanceSubCategory}`
                    : party.balanceCategory}
                </p>
              )}
              {party.balanceReason && <p className="text-stone-700">{party.balanceReason}</p>}
            </div>
            {party.initialBalance !== undefined && party.initialBalance !== 0 && (
              <div className="text-left sm:text-right shrink-0">
                <span className="font-bold text-amber-900">
                  {formatCurrency(party.initialBalance)}
                </span>
                {party.initialBalanceDateBS && (
                  <div className="text-[11px] text-stone-500">
                    {formatDate(party.initialBalanceDateBS)}
                  </div>
                )}
              </div>
            )}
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
          <div className="overflow-x-auto rounded-2xl border border-stone-200">
            <table className="w-full text-left text-xs sm:text-sm border-collapse [&_th]:border [&_th]:border-stone-200 [&_td]:border [&_td]:border-stone-200">
              <thead>
                <tr className="bg-stone-100 text-stone-600 font-semibold border-b border-stone-200">
                  <th className="px-2 py-2.5 w-px whitespace-nowrap text-center">S.N.</th>
                  <th className="px-2.5 py-2.5 w-px whitespace-nowrap">{t.dateBS}</th>
                  <th className="p-3">{t.category}</th>
                  <th className="p-3">{t.paymentMethod}</th>
                  <th className="p-3 text-right">{t.amount}</th>
                  <th className="px-2.5 py-2.5 w-px whitespace-nowrap text-center print:hidden">
                    {t.actions}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 font-medium">
                {transactions.map((tx, idx) => {
                  const isCredit = tx.paymentMethod === 'CREDIT';
                  const isInflow = tx.type === 'INCOME';
                  const displayNotes = getDisplayNotes(tx);
                  return (
                    <tr key={tx.id || idx} className="hover:bg-stone-50/80 transition-colors">
                      <td className="px-2 py-2.5 w-px whitespace-nowrap text-center text-stone-400">
                        {idx + 1}
                      </td>
                      <td className="px-2.5 py-2.5 w-px whitespace-nowrap text-stone-700">
                        {formatDate(tx.dateBS)}
                      </td>
                      <td className="p-3">
                        <div className="font-semibold text-stone-900">{getDisplayCategory(tx)}</div>
                        {displayNotes && (
                          <div className="text-[11px] text-stone-500 font-normal">{displayNotes}</div>
                        )}
                      </td>
                      <td className="p-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                            isCredit
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-stone-100 text-stone-700'
                          }`}
                        >
                          {tx.paymentMethod}
                        </span>
                      </td>
                      <td
                        className={`p-3 text-right font-bold ${
                          isInflow ? 'text-emerald-600' : 'text-rose-600'
                        }`}
                      >
                        {isInflow ? '+ ' : '- '}
                        {formatCurrency(tx.amount)}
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
                className="px-4 py-2 rounded-xl text-xs sm:text-sm font-medium text-stone-600 hover:bg-stone-100"
              >
                {t.cancel}
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={onConfirmDeleteTx}
                className="px-4 py-2 rounded-xl text-xs sm:text-sm font-bold bg-rose-600 hover:bg-rose-700 text-white disabled:opacity-50"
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
