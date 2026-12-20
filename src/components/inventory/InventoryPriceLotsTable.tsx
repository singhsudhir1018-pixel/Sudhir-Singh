import { Layers, ClipboardList, Minus } from 'lucide-react';
import { InventoryItem, InventoryLogReason, InventoryLot } from '../../types';
import { AdjustMode } from './inventoryUtils';

interface PriceLotRow {
  item: InventoryItem;
  lot: InventoryLot;
  currentValue: number;
}

interface InventoryPriceLotsTableProps {
  language: 'en' | 'ne';
  t: any;
  allActivePriceLots: PriceLotRow[];
  formatDate: (dateBS: string) => string;
  formatNumber: (val: number) => string;
  formatCurrency: (val: number) => string;
  openAdjustModal: (
    item: InventoryItem | null,
    mode: AdjustMode,
    presetReasonCategory?: InventoryLogReason,
    presetLotId?: string
  ) => void;
}

export default function InventoryPriceLotsTable({
  language,
  t,
  allActivePriceLots,
  formatDate,
  formatNumber,
  formatCurrency,
  openAdjustModal,
}: InventoryPriceLotsTableProps) {
  return (
    <div className="bg-white rounded-2xl border border-stone-200 shadow-sm overflow-x-auto">
      <div className="p-3.5 bg-indigo-50/70 border-b border-indigo-100 text-xs text-indigo-800 font-medium flex items-center gap-2">
        <Layers size={15} />
        <span>
          {language === 'ne'
            ? 'यहाँ प्रत्येक सामग्रीको फरक-फरक खरिद दर (मूल्य लट) र बाँकी मात्रा देखिन्छ। तपाईंले चाहेको लटबाट सीधै प्रयोग वा क्षति घटाउन सक्नुहुन्छ।'
            : 'View all active stock batches grouped by purchase rate. You can directly record usage or loss from any specific price lot.'}
        </span>
      </div>
      <table className="w-full text-left border-collapse min-w-[950px] [&_th]:border [&_th]:border-stone-200 [&_td]:border [&_td]:border-stone-200">
        <thead>
          <tr className="bg-stone-50 text-stone-600 font-semibold text-xs uppercase tracking-wider">
            <th className="p-3 w-12 text-center">{t.sn}</th>
            <th className="p-3">{t.itemName}</th>
            <th className="p-3 whitespace-nowrap">{t.dateBS}</th>
            <th className="p-3 text-right">{language === 'ne' ? 'खरिद दर (प्रति एकाइ)' : 'Unit Rate'}</th>
            <th className="p-3 text-right">{language === 'ne' ? 'सुरुको मात्रा' : 'Initial Qty'}</th>
            <th className="p-3 text-right text-emerald-700">{language === 'ne' ? 'लटमा बाँकी' : 'Lot Remaining'}</th>
            <th className="p-3 text-right">{language === 'ne' ? 'बाँकी मूल्य' : 'Remaining Value'}</th>
            <th className="p-3">{t.notes}</th>
            <th className="p-3 text-center">{t.actions}</th>
          </tr>
        </thead>
        <tbody className="text-sm">
          {allActivePriceLots.map(({ item, lot, currentValue }, idx) => (
            <tr key={`${item.id}-${lot.id}`} className="hover:bg-stone-50/80 transition-colors">
              <td className="p-3 text-center text-stone-500 tabular-nums">{idx + 1}</td>
              <td className="p-3">
                <div className="font-semibold text-stone-800">{item.itemName}</div>
                <div className="text-[11px] text-stone-400">{item.category}</div>
              </td>
              <td className="p-3 text-stone-600 whitespace-nowrap">
                {lot.dateBS ? formatDate(lot.dateBS) : '—'}
              </td>
              <td className="p-3 text-right font-bold text-indigo-700 tabular-nums whitespace-nowrap">
                {formatCurrency(lot.unitPrice)} / {item.unit}
              </td>
              <td className="p-3 text-right text-stone-500 tabular-nums whitespace-nowrap">
                {formatNumber(lot.initialQty)} {item.unit}
              </td>
              <td className="p-3 text-right font-extrabold text-emerald-700 tabular-nums whitespace-nowrap">
                {formatNumber(lot.remainingQty)} {item.unit}
              </td>
              <td className="p-3 text-right font-semibold text-stone-800 tabular-nums whitespace-nowrap">
                {formatCurrency(currentValue)}
              </td>
              <td className="p-3 text-stone-600 text-xs max-w-[200px] truncate">
                {lot.notes || '—'}
              </td>
              <td className="p-3 text-center whitespace-nowrap">
                <div className="flex justify-center items-center gap-1.5">
                  <button
                    onClick={() => openAdjustModal(item, 'DEDUCT', 'USED', lot.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold bg-sky-50 text-sky-700 hover:bg-sky-100 border border-sky-200 rounded-lg"
                  >
                    <ClipboardList size={12} />
                    <span>{language === 'ne' ? 'प्रयोग' : 'Use'}</span>
                  </button>
                  <button
                    onClick={() => openAdjustModal(item, 'DEDUCT', 'DAMAGED', lot.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200 rounded-lg"
                  >
                    <Minus size={12} />
                    <span>{language === 'ne' ? 'क्षति' : 'Loss'}</span>
                  </button>
                </div>
              </td>
            </tr>
          ))}
          {allActivePriceLots.length === 0 && (
            <tr>
              <td colSpan={9} className="p-8 text-center text-stone-500">
                {t.noData}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
