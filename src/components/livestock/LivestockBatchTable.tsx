import { Bird, Plus, Edit2, Trash2, History } from 'lucide-react';
import { Batch, LivestockSpecies } from '../../types';
import {
  QuickEventType,
  getAliveCount,
  getMortalityPercent,
} from './livestockUtils';

interface LivestockBatchTableProps {
  language: 'en' | 'ne';
  t: any;
  loading: boolean;
  filteredBatches: Batch[];
  getSpeciesLabel: (species?: LivestockSpecies) => string;
  getSupplierDisplay: (b: Batch) => string;
  getBatchFinancials: (b: Batch) => {
    totalExpense: number;
    totalIncome: number;
    creditIncome?: number;
    netProfit: number;
  };
  formatDate: (dateBS: string) => string;
  formatNumber: (val: number) => string;
  formatCurrency: (val: number) => string;
  onAddBatch: () => void;
  onOpenEvent: (b: Batch, type: QuickEventType) => void;
  onViewHistory: (b: Batch) => void;
  onEditBatch: (b: Batch) => void;
  onDeleteBatch: (b: Batch) => void;
}

export default function LivestockBatchTable({
  language,
  t,
  loading,
  filteredBatches,
  getSpeciesLabel,
  getSupplierDisplay,
  getBatchFinancials,
  formatDate,
  formatNumber,
  formatCurrency,
  onAddBatch,
  onOpenEvent,
  onViewHistory,
  onEditBatch,
  onDeleteBatch,
}: LivestockBatchTableProps) {
  return (
    <div className="bg-white rounded-2xl border border-stone-200 shadow-xs overflow-hidden">
      {loading ? (
        <div className="p-12 flex justify-center">
          <div className="w-7 h-7 border-4 border-emerald-200 border-t-emerald-600 rounded-full animate-spin" />
        </div>
      ) : filteredBatches.length === 0 ? (
        <div className="p-12 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
            <Bird size={24} />
          </div>
          <p className="text-stone-600 font-medium">
            {language === 'ne'
              ? 'कुनै पशुपन्छी ब्याच फेला परेन। नयाँ ब्याच थप्नुहोस्!'
              : 'No livestock batches found. Add your first batch!'}
          </p>
          <button
            onClick={onAddBatch}
            className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white text-sm font-semibold rounded-xl hover:bg-emerald-700"
          >
            <Plus size={16} />
            <span>{t.addLivestockBatch || 'Add Livestock Batch'}</span>
          </button>
        </div>
      ) : (
        <>
        <div className="px-4 py-2 bg-stone-50/70 border-b border-stone-200 text-[11px] text-stone-500 flex items-center justify-between">
          <span>
            {language === 'ne'
              ? 'कुनै पनि ब्याचको पङ्क्तिमा डबल क्लिक (Double-click) गरी मृत्यु, कारण र बिक्रीको पूरा इतिहास हेर्नुहोस्।'
              : 'Tip: Double-click any batch row to view detailed mortality, causes, and sales history.'}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse [&_th]:border [&_th]:border-stone-200 [&_td]:border [&_td]:border-stone-200 text-sm">
            <thead className="bg-stone-50 text-stone-600 text-xs uppercase tracking-wider">
              <tr>
                <th className="py-3 px-3 text-center w-px whitespace-nowrap">
                  {language === 'ne' ? 'क्र.सं.' : '#'}
                </th>
                <th className="py-3 px-3">{language === 'ne' ? 'ब्याच र प्रकार' : 'Batch & Type'}</th>
                <th className="py-3 px-3">{language === 'ne' ? 'आपूर्तिकर्ता' : 'Supplier'}</th>
                <th className="py-3 px-3 w-px whitespace-nowrap">{t.date || 'Date (B.S.)'}</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">
                  {t.initialQuantity || 'Purchased'}
                </th>
                <th className="py-3 px-3 text-right whitespace-nowrap">
                  {t.addedQuantity || 'Added'}
                </th>
                <th className="py-3 px-3 text-right whitespace-nowrap text-rose-700">
                  {t.mortalityDead || 'Dead'}
                </th>
                <th className="py-3 px-3 text-right whitespace-nowrap text-indigo-700">
                  {t.soldQuantity || 'Sold'}
                </th>
                <th className="py-3 px-3 text-right whitespace-nowrap text-emerald-700">
                  {t.currentAlive || 'Alive'}
                </th>
                <th className="py-3 px-3 text-right whitespace-nowrap">
                  {language === 'ne' ? 'खर्च / आम्दानी' : 'Cost / Income'}
                </th>
                <th className="py-3 px-3 text-center whitespace-nowrap">
                  {t.actions || 'Actions'}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-200">
              {filteredBatches.map((b, idx) => {
                const alive = getAliveCount(b);
                const fin = getBatchFinancials(b);
                const mortPct = getMortalityPercent(b);
                return (
                  <tr
                    key={b.id}
                    onDoubleClick={(e) => {
                      if ((e.target as HTMLElement).closest('button')) return;
                      onViewHistory(b);
                    }}
                    title={
                      language === 'ne'
                        ? 'इतिहास हेर्न डबल क्लिक गर्नुहोस्'
                        : 'Double-click to view history'
                    }
                    className="hover:bg-emerald-50/40 transition-colors cursor-pointer select-none"
                  >
                    <td className="py-3 px-3 text-center text-stone-400 font-medium tabular-nums">
                      {idx + 1}
                    </td>
                    <td className="py-3 px-3 min-w-[170px]">
                      <div className="font-bold text-stone-800">{b.batchName}</div>
                      <div className="text-xs text-stone-500 mt-0.5">
                        {getSpeciesLabel(b.species)} ·{' '}
                        <span
                          className={
                            b.status === 'ACTIVE'
                              ? 'text-emerald-700 font-semibold'
                              : 'text-stone-500'
                          }
                        >
                          {b.status === 'ACTIVE' ? t.active || 'Active' : t.completed || 'Completed'}
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-3 min-w-[140px]">
                      <div className="font-medium text-stone-700">{getSupplierDisplay(b)}</div>
                      {b.unitPrice ? (
                        <div className="text-xs text-stone-400 tabular-nums">
                          @ {formatCurrency(b.unitPrice)}
                        </div>
                      ) : null}
                    </td>
                    <td className="py-3 px-3 w-px whitespace-nowrap text-xs text-stone-600 tabular-nums">
                      {formatDate(b.startDateBS)}
                    </td>
                    <td className="py-3 px-3 text-right font-semibold text-stone-800 tabular-nums">
                      {formatNumber(b.initialCount || 0)}
                    </td>
                    <td className="py-3 px-3 text-right font-medium text-sky-700 tabular-nums">
                      {formatNumber(b.addedCount || 0)}
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums">
                      <div className="font-bold text-rose-600">{formatNumber(b.deadCount || 0)}</div>
                      <div className="text-[11px] text-stone-400">{mortPct}%</div>
                    </td>
                    <td className="py-3 px-3 text-right font-semibold text-indigo-700 tabular-nums">
                      {formatNumber(b.soldCount || 0)}
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums">
                      <span className="font-extrabold text-base text-emerald-700">
                        {formatNumber(alive)}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums whitespace-nowrap">
                      <div className="text-xs text-rose-600">
                        {language === 'ne' ? 'खर्च' : 'Exp'}: {formatCurrency(fin.totalExpense)}
                      </div>
                      <div className="text-xs text-emerald-700 font-semibold">
                        {language === 'ne' ? 'आम्दानी' : 'Inc'}: {formatCurrency(fin.totalIncome)}
                      </div>
                      {(fin.creditIncome || 0) > 0 && (
                        <div className="text-[10px] text-rose-600 font-semibold">
                          {language === 'ne' ? 'बाँकी' : 'Due'}: {formatCurrency(fin.creditIncome || 0)}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <div className="flex items-center justify-center gap-1">
                        <button
                          onClick={() => onOpenEvent(b, 'MORTALITY')}
                          disabled={alive <= 0}
                          title={t.recordMortality || 'Record Death'}
                          className="px-2 py-1 text-xs font-semibold rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200 disabled:opacity-40"
                        >
                          {t.recordMortality || '+ Death'}
                        </button>
                        <button
                          onClick={() => onOpenEvent(b, 'SALE')}
                          disabled={alive <= 0}
                          title={t.recordSale || 'Record Sale'}
                          className="px-2 py-1 text-xs font-semibold rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200 disabled:opacity-40"
                        >
                          {t.recordSale || '+ Sale'}
                        </button>
                        <button
                          onClick={() => onOpenEvent(b, 'ADDITION')}
                          title={t.recordAddition || 'Add Stock'}
                          className="px-2 py-1 text-xs font-semibold rounded-lg bg-sky-50 text-sky-700 hover:bg-sky-100 border border-sky-200"
                        >
                          {t.recordAddition || '+ Add'}
                        </button>
                        <button
                          onClick={() => onViewHistory(b)}
                          title={t.viewBatchHistory || 'Batch History'}
                          className="p-1.5 text-stone-600 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg"
                        >
                          <History size={16} />
                        </button>
                        <button
                          onClick={() => onEditBatch(b)}
                          title={t.edit || 'Edit'}
                          className="p-1.5 text-stone-600 hover:text-blue-700 hover:bg-blue-50 rounded-lg"
                        >
                          <Edit2 size={16} />
                        </button>
                        <button
                          onClick={() => onDeleteBatch(b)}
                          title={t.delete || 'Delete'}
                          className="p-1.5 text-stone-600 hover:text-rose-700 hover:bg-rose-50 rounded-lg"
                        >
                          <Trash2 size={16} />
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
  );
}
