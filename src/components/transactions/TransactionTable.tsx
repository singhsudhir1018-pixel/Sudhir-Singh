import {
  Edit2,
  Trash2,
  ArrowUpDown,
  ArrowDown,
  ArrowUp,
  Paperclip,
} from 'lucide-react';
import { Transaction } from '../../types';

interface TransactionTableProps {
  t: any;
  language: 'en' | 'ne';
  filteredTransactions: Transaction[];
  sortMode: 'LATEST_FIRST' | 'OLDEST_FIRST' | 'AMOUNT_HIGH' | 'AMOUNT_LOW';
  onToggleDateSort: () => void;
  getDisplayCategory: (tx: Transaction) => string;
  getDisplayNotes: (tx: Transaction) => string;
  formatDate: (dateBS: string) => string;
  formatCurrency: (val: number) => string;
  onPreviewTx: (tx: Transaction) => void;
  onPreviewBill: (bill: { url: string; name?: string; type?: string }) => void;
  onEdit: (tx: Transaction) => void;
  onDelete: (id: string) => void;
}

export default function TransactionTable({
  t,
  language,
  filteredTransactions,
  sortMode,
  onToggleDateSort,
  getDisplayCategory,
  getDisplayNotes,
  formatDate,
  formatCurrency,
  onPreviewTx,
  onPreviewBill,
  onEdit,
  onDelete,
}: TransactionTableProps) {
  return (
    <div className="bg-white rounded-2xl border border-stone-200 shadow-sm overflow-x-auto">
      <table className="w-full text-left border-collapse min-w-[800px] [&_th]:border [&_th]:border-stone-200 [&_td]:border [&_td]:border-stone-200">
        <thead>
          <tr className="bg-stone-50 border-b border-stone-200 text-stone-500 font-medium text-sm">
            <th className="px-2.5 py-3 w-px whitespace-nowrap">{t.sn}</th>
            <th
              className="px-2.5 py-3 w-px whitespace-nowrap cursor-pointer hover:bg-stone-100 transition-colors select-none group"
              onClick={onToggleDateSort}
              title={
                language === 'ne'
                  ? 'मिति अनुसार क्रमबद्ध गर्न क्लिक गर्नुहोस्'
                  : 'Click to toggle sort by date'
              }
            >
              <div className="flex flex-col items-start gap-0.5">
                <div className="flex items-center space-x-1">
                  <span className="group-hover:text-stone-800 font-semibold">{t.dateBS}</span>
                  <span className="p-0.5 rounded group-hover:bg-stone-200 transition-colors">
                    {sortMode === 'LATEST_FIRST' ? (
                      <ArrowDown size={14} className="text-emerald-600" />
                    ) : sortMode === 'OLDEST_FIRST' ? (
                      <ArrowUp size={14} className="text-blue-600" />
                    ) : (
                      <ArrowUpDown size={13} className="text-stone-400" />
                    )}
                  </span>
                </div>
                {sortMode === 'LATEST_FIRST' && (
                  <span className="text-[10px] leading-none font-medium px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap">
                    {language === 'ne' ? 'नयाँ पहिले' : 'Latest'}
                  </span>
                )}
                {sortMode === 'OLDEST_FIRST' && (
                  <span className="text-[10px] leading-none font-medium px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 whitespace-nowrap">
                    {language === 'ne' ? 'पुरानो पहिले' : 'Oldest'}
                  </span>
                )}
              </div>
            </th>
            <th className="p-3 sm:p-4">{t.category}</th>
            <th className="p-3 sm:p-4">
              {t.notes || (language === 'ne' ? 'कैफियत' : 'Remarks / Notes')}
            </th>
            <th className="p-3 sm:p-4 text-right whitespace-nowrap">{t.amount}</th>
            <th className="p-3 sm:p-4 text-center w-px whitespace-nowrap">{t.actions}</th>
          </tr>
        </thead>
        <tbody>
          {filteredTransactions.map((tx, index) => {
            const displayCategory = getDisplayCategory(tx);
            const displayNotes = getDisplayNotes(tx);
            return (
              <tr
                key={tx.id}
                className="border-b border-stone-100 hover:bg-stone-50 cursor-pointer"
                onDoubleClick={() => onPreviewTx(tx)}
              >
                <td className="px-2.5 py-3 w-px whitespace-nowrap text-center text-stone-600 text-xs sm:text-sm">
                  {index + 1}
                </td>
                <td className="px-2.5 py-3 w-px whitespace-nowrap text-stone-600 text-xs sm:text-sm">
                  {formatDate(tx.dateBS)}
                </td>
                <td className="p-4 text-stone-800">{displayCategory}</td>
                <td className="p-4 text-stone-700 min-w-[200px] max-w-md whitespace-pre-wrap break-words text-sm">
                  {displayNotes ? displayNotes : <span className="text-stone-400">-</span>}
                </td>
                <td
                  className={`p-4 text-right font-medium ${
                    tx.type === 'INCOME'
                      ? 'text-emerald-600'
                      : tx.type === 'CAPITAL_INFLOW'
                      ? 'text-indigo-600'
                      : 'text-rose-600'
                  }`}
                >
                  {formatCurrency(tx.amount)}
                </td>
                <td className="p-4 text-center">
                  <div
                    className="flex justify-center items-center space-x-1.5"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {tx.receiptUrl && (
                      <button
                        onClick={() =>
                          onPreviewBill({
                            url: tx.receiptUrl!,
                            name: tx.receiptName,
                            type: tx.receiptType,
                          })
                        }
                        className="p-1.5 text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg"
                        title={t.viewBill || 'View Bill'}
                      >
                        <Paperclip size={16} />
                      </button>
                    )}
                    <button
                      onClick={() => onEdit(tx)}
                      className="p-1.5 text-stone-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg"
                    >
                      <Edit2 size={16} />
                    </button>
                    <button
                      onClick={() => onDelete(tx.id)}
                      className="p-1.5 text-stone-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </td>
              </tr>
            );
          })}
          {filteredTransactions.length === 0 && (
            <tr>
              <td colSpan={6} className="p-8 text-center text-stone-500">
                {t.noData}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
