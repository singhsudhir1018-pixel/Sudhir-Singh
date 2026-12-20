import { RotateCcw } from 'lucide-react';
import { InventoryLog } from '../../types';
import { getReasonBadge } from './inventoryUtils';

interface InventoryLogsTableProps {
  language: 'en' | 'ne';
  t: any;
  filteredLogs: InventoryLog[];
  formatDate: (dateBS: string) => string;
  formatNumber: (val: number) => string;
  formatCurrency: (val: number) => string;
  onRequestRevert: (log: InventoryLog) => void;
}

export default function InventoryLogsTable({
  language,
  t,
  filteredLogs,
  formatDate,
  formatNumber,
  formatCurrency,
  onRequestRevert,
}: InventoryLogsTableProps) {
  return (
    <div className="bg-white rounded-2xl border border-stone-200 shadow-sm overflow-x-auto">
      <table className="w-full text-left border-collapse min-w-[1000px] [&_th]:border [&_th]:border-stone-200 [&_td]:border [&_td]:border-stone-200">
        <thead>
          <tr className="bg-stone-50 text-stone-600 font-semibold text-xs uppercase tracking-wider">
            <th className="p-3 w-12 text-center">{t.sn}</th>
            <th className="p-3 whitespace-nowrap">{t.dateBS}</th>
            <th className="p-3">{t.itemName}</th>
            <th className="p-3">{t.reasonType || 'Type'}</th>
            <th className="p-3">{t.reasonDetailsLabel || 'Reason'}</th>
            <th className="p-3 text-right">{t.previousStockLabel || 'Previous'}</th>
            <th className="p-3 text-right">{t.changeQtyLabel || 'Change'}</th>
            <th className="p-3 text-right">{language === 'ne' ? 'दर / रकम' : 'Rate / Value'}</th>
            <th className="p-3 text-right">{t.newStockLabel || 'Remaining'}</th>
            <th className="p-3 text-center">{t.actions}</th>
          </tr>
        </thead>
        <tbody className="text-sm">
          {filteredLogs.map((log, index) => {
            const badge = getReasonBadge(log.reasonCategory, t);
            const isAdd = log.actionType === 'ADD';
            const val = Number(log.totalValue) || Number(log.lossValue) || (Number(log.unitPrice) || 0) * log.quantity;
            return (
              <tr key={log.id} className="hover:bg-stone-50/80 transition-colors">
                <td className="p-3 text-center text-stone-500 tabular-nums">{index + 1}</td>
                <td className="p-3 text-stone-600 whitespace-nowrap">{formatDate(log.dateBS)}</td>
                <td className="p-3 font-semibold text-stone-800">{log.itemName}</td>
                <td className="p-3 whitespace-nowrap">
                  <span
                    className={`inline-flex px-2.5 py-0.5 rounded-md text-xs font-semibold border ${badge.cls}`}
                  >
                    {badge.label}
                  </span>
                </td>
                <td className="p-3 text-stone-700 max-w-xs">{log.reason}</td>
                <td className="p-3 text-right text-stone-500 tabular-nums whitespace-nowrap">
                  {formatNumber(log.previousStock)} {log.unit}
                </td>
                <td
                  className={`p-3 text-right font-bold tabular-nums whitespace-nowrap ${
                    isAdd ? 'text-emerald-700' : 'text-rose-600'
                  }`}
                >
                  {isAdd ? '+' : '-'}
                  {formatNumber(log.quantity)} {log.unit}
                </td>
                <td className="p-3 text-right tabular-nums whitespace-nowrap">
                  {Number(log.unitPrice) > 0 || val > 0 ? (
                    <div>
                      <div className="font-semibold text-stone-800">
                        {formatCurrency(val)}
                      </div>
                      {Number(log.unitPrice) > 0 && (
                        <div className="text-[11px] text-stone-500">
                          @ {formatCurrency(Number(log.unitPrice))}/{log.unit}
                        </div>
                      )}
                    </div>
                  ) : (
                    <span className="text-stone-400">—</span>
                  )}
                </td>
                <td className="p-3 text-right font-semibold text-stone-800 tabular-nums whitespace-nowrap">
                  {formatNumber(log.newStock)} {log.unit}
                </td>
                <td className="p-3 text-center whitespace-nowrap">
                  {log.reasonCategory !== 'INITIAL' ? (
                    <button
                      onClick={() => onRequestRevert(log)}
                      title={t.revertAdjustment || 'Undo'}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-stone-600 hover:text-rose-700 hover:bg-rose-50 border border-stone-200 rounded-lg transition-colors"
                    >
                      <RotateCcw size={13} />
                      <span>{language === 'ne' ? 'फिर्ता' : 'Undo'}</span>
                    </button>
                  ) : (
                    <span className="text-xs text-stone-400">—</span>
                  )}
                </td>
              </tr>
            );
          })}
          {filteredLogs.length === 0 && (
            <tr>
              <td colSpan={10} className="p-8 text-center text-stone-500">
                {t.noData}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
