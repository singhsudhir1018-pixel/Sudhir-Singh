import {
  Plus,
  Minus,
  Edit2,
  Trash2,
  History,
  ClipboardList,
  Layers,
} from 'lucide-react';
import { InventoryItem, InventoryLogReason } from '../../types';
import { AdjustMode, InventoryItemTotals } from './inventoryUtils';

interface InventorySummaryTableProps {
  language: 'en' | 'ne';
  t: any;
  loading: boolean;
  filteredInventory: InventoryItem[];
  computeTotals: (item: InventoryItem) => InventoryItemTotals;
  formatDate: (dateBS: string) => string;
  formatNumber: (val: number) => string;
  formatCurrency: (val: number) => string;
  openAdjustModal: (
    item: InventoryItem | null,
    mode: AdjustMode,
    presetReasonCategory?: InventoryLogReason,
    presetLotId?: string
  ) => void;
  onViewHistory: (item: InventoryItem) => void;
  onEdit: (item: InventoryItem) => void;
  onDelete: (item: InventoryItem) => void;
}

export default function InventorySummaryTable({
  language,
  t,
  loading,
  filteredInventory,
  computeTotals,
  formatDate,
  formatNumber,
  formatCurrency,
  openAdjustModal,
  onViewHistory,
  onEdit,
  onDelete,
}: InventorySummaryTableProps) {
  return (
    <div className="bg-white rounded-2xl border border-stone-200 shadow-sm overflow-x-auto">
      {loading ? (
        <div className="p-12 flex justify-center">
          <div className="w-7 h-7 border-4 border-emerald-200 border-t-emerald-600 rounded-full animate-spin" />
        </div>
      ) : (
        <table className="w-full text-left border-collapse min-w-[1120px] [&_th]:border [&_th]:border-stone-200 [&_td]:border [&_td]:border-stone-200">
          <thead>
            <tr className="bg-stone-50 text-stone-600 font-semibold text-xs uppercase tracking-wider">
              <th className="p-3 w-12 text-center">{t.sn}</th>
              <th className="p-3">{t.itemName}</th>
              <th className="p-3">{t.category}</th>
              <th className="p-3 text-right">{t.totalStockHad || 'Total Had'}</th>
              <th className="p-3 text-right text-rose-700">{t.damagedOrLost || 'Damaged / Lost'}</th>
              <th className="p-3 text-right text-sky-700">{t.usedStockLabel || 'Used'}</th>
              <th className="p-3 text-right text-emerald-700">{t.remainingInStock || 'In Stock Now'}</th>
              <th className="p-3 text-center">{t.status}</th>
              <th className="p-3 text-center">{t.actions}</th>
            </tr>
          </thead>
          <tbody className="text-sm">
            {filteredInventory.map((item, index) => {
              const {
                current,
                damagedLost,
                used,
                totalHad,
                unitPrice,
                stockValue,
                lossValue,
                activeLots,
                hasMultipleRates,
                minRate,
                maxRate,
              } = computeTotals(item);
              const isOutOfStock = current <= 0;
              const isLowStock = !isOutOfStock && current < (Number(item.minThreshold) || 0);

              return (
                <tr
                  key={item.id}
                  className={`hover:bg-stone-50/80 transition-colors ${
                    isOutOfStock ? 'bg-rose-50/30' : isLowStock ? 'bg-amber-50/20' : ''
                  }`}
                >
                  <td className="p-3 text-center text-stone-500 tabular-nums">{index + 1}</td>
                  <td className="p-3">
                    <div className="font-semibold text-stone-800">{item.itemName}</div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-stone-500 mt-1">
                      {unitPrice > 0 && (
                        <span className="tabular-nums">
                          {hasMultipleRates
                            ? `${language === 'ne' ? 'औसत दर' : 'Avg Rate'}: ${formatCurrency(unitPrice)}/${item.unit}`
                            : `${formatCurrency(unitPrice)} / ${item.unit}`}
                        </span>
                      )}
                      {activeLots.length > 0 && (
                        <button
                          type="button"
                          onClick={() => onViewHistory(item)}
                          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border font-semibold transition-colors ${
                            hasMultipleRates
                              ? 'bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100'
                              : 'bg-stone-100 text-stone-600 border-stone-200 hover:bg-stone-200'
                          }`}
                          title={language === 'ne' ? 'मूल्य लट र इतिहास हेर्नुहोस्' : 'View price lots & history'}
                        >
                          <Layers size={10} />
                          <span>
                            {hasMultipleRates
                              ? `${activeLots.length} ${language === 'ne' ? 'लट' : 'lots'} (${formatCurrency(minRate)}–${formatCurrency(maxRate)})`
                              : `${activeLots.length} ${language === 'ne' ? 'लट' : 'lot'}`}
                          </span>
                        </button>
                      )}
                      {item.expiryDateBS && <span>Exp: {formatDate(item.expiryDateBS)}</span>}
                    </div>
                  </td>
                  <td className="p-3 text-stone-600">
                    <div>{item.category}</div>
                    {item.subCategory && (
                      <div className="text-[11px] text-stone-400">{item.subCategory}</div>
                    )}
                  </td>
                  <td className="p-3 text-right font-semibold text-stone-700 tabular-nums whitespace-nowrap">
                    {formatNumber(totalHad)} {item.unit}
                  </td>
                  <td className="p-3 text-right tabular-nums whitespace-nowrap">
                    {damagedLost > 0 ? (
                      <div>
                        <span className="inline-flex px-2 py-0.5 rounded-md bg-rose-100 text-rose-700 font-bold text-xs">
                          -{formatNumber(damagedLost)} {item.unit}
                        </span>
                        {lossValue > 0 && (
                          <div className="text-[11px] text-rose-600 mt-0.5">
                            {formatCurrency(lossValue)}
                          </div>
                        )}
                      </div>
                    ) : (
                      <span className="text-stone-400">0 {item.unit}</span>
                    )}
                  </td>
                  <td className="p-3 text-right tabular-nums whitespace-nowrap">
                    {used > 0 ? (
                      <span className="font-semibold text-sky-700">
                        {formatNumber(used)} {item.unit}
                      </span>
                    ) : (
                      <span className="text-stone-400">0 {item.unit}</span>
                    )}
                  </td>
                  <td className="p-3 text-right tabular-nums whitespace-nowrap">
                    <div
                      className={`font-extrabold ${
                        isOutOfStock || isLowStock ? 'text-rose-600' : 'text-emerald-700'
                      }`}
                    >
                      {formatNumber(current)} {item.unit}
                    </div>
                    {stockValue > 0 && (
                      <div className="text-[11px] font-semibold text-stone-600">
                        {formatCurrency(stockValue)}
                      </div>
                    )}
                    <div className="text-[10px] text-stone-400">
                      Min: {formatNumber(item.minThreshold)} {item.unit}
                    </div>
                  </td>
                  <td className="p-3 text-center whitespace-nowrap">
                    {isOutOfStock ? (
                      <span className="inline-flex px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-100 text-rose-700">
                        {t.outOfStock || 'Out of Stock'}
                      </span>
                    ) : isLowStock ? (
                      <span className="inline-flex px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-800">
                        {t.lowStock}
                      </span>
                    ) : (
                      <span className="inline-flex px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-700">
                        {t.safe}
                      </span>
                    )}
                  </td>
                  <td className="p-3 text-center whitespace-nowrap">
                    <div className="flex justify-center items-center gap-1">
                      <button
                        onClick={() => openAdjustModal(item, 'ADD', 'ADD')}
                        title={t.addStockBtn || 'Add Stock'}
                        className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-semibold bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors"
                      >
                        <Plus size={12} />
                        <span>{language === 'ne' ? 'थप' : 'Add'}</span>
                      </button>

                      <button
                        onClick={() => openAdjustModal(item, 'DEDUCT', 'USED')}
                        disabled={current <= 0}
                        title={t.useStockBtn || 'Use / Consume'}
                        className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-semibold bg-sky-50 text-sky-700 hover:bg-sky-100 border border-sky-200 rounded-lg transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <ClipboardList size={12} />
                        <span>{language === 'ne' ? 'प्रयोग' : 'Use'}</span>
                      </button>

                      <button
                        onClick={() => openAdjustModal(item, 'DEDUCT', 'DAMAGED')}
                        disabled={current <= 0}
                        title={t.damageLossBtn || 'Damage / Loss'}
                        className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-semibold bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200 rounded-lg transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <Minus size={12} />
                        <span>{language === 'ne' ? 'क्षति' : 'Loss'}</span>
                      </button>

                      <button
                        onClick={() => onViewHistory(item)}
                        title={
                          language === 'ne'
                            ? 'मूल्य लट र इतिहास'
                            : 'Price Lots & Stock History'
                        }
                        className="p-1.5 text-stone-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors"
                      >
                        <History size={16} />
                      </button>

                      <button
                        onClick={() => onEdit(item)}
                        title={t.edit}
                        className="p-1.5 text-stone-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                      >
                        <Edit2 size={16} />
                      </button>

                      <button
                        onClick={() => onDelete(item)}
                        title={t.delete}
                        className="p-1.5 text-stone-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
            {filteredInventory.length === 0 && (
              <tr>
                <td colSpan={9} className="p-8 text-center text-stone-500">
                  {t.noData}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      )}
    </div>
  );
}
