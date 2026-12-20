import {
  Plus,
  Minus,
  X,
  History,
  RotateCcw,
  ClipboardList,
  Layers,
  Trash2,
} from 'lucide-react';
import { InventoryItem, InventoryLog, InventoryLogReason, InventoryLot } from '../../types';
import { AdjustMode, InventoryItemTotals, getReasonBadge } from './inventoryUtils';

interface InventoryHistoryModalProps {
  activeHistoryItem: InventoryItem | null;
  activeHistoryLogs: InventoryLog[];
  onCloseHistory: () => void;
  computeTotals: (item: InventoryItem) => InventoryItemTotals;
  openAdjustModal: (
    item: InventoryItem | null,
    mode: AdjustMode,
    presetReasonCategory?: InventoryLogReason,
    presetLotId?: string
  ) => void;
  confirmRevertLog: InventoryLog | null;
  setConfirmRevertLog: (log: InventoryLog | null) => void;
  revertingLogId: string | null;
  revertError: string | null;
  setRevertError: (err: string | null) => void;
  onConfirmRevertLog: () => void;
  deleteTargetItem: InventoryItem | null;
  setDeleteTargetItem: (item: InventoryItem | null) => void;
  isDeletingItem: boolean;
  onConfirmDeleteItem: () => void;
  language: 'en' | 'ne';
  t: any;
  formatDate: (dateBS: string) => string;
  formatNumber: (val: number) => string;
  formatCurrency: (val: number) => string;
}

export default function InventoryHistoryModal({
  activeHistoryItem,
  activeHistoryLogs,
  onCloseHistory,
  computeTotals,
  openAdjustModal,
  confirmRevertLog,
  setConfirmRevertLog,
  revertingLogId,
  revertError,
  setRevertError,
  onConfirmRevertLog,
  deleteTargetItem,
  setDeleteTargetItem,
  isDeletingItem,
  onConfirmDeleteItem,
  language,
  t,
  formatDate,
  formatNumber,
  formatCurrency,
}: InventoryHistoryModalProps) {
  return (
    <>
      {/* MODAL 3: Per-Item Stock History & Price Lots Modal */}
      {activeHistoryItem && (
        <div className="fixed inset-0 bg-stone-900/50 flex items-center justify-center p-3 sm:p-4 z-50">
          <div className="bg-white rounded-2xl w-full max-w-4xl max-h-[90dvh] flex flex-col shadow-xl overflow-hidden">
            <div className="flex flex-wrap justify-between items-center gap-3 p-4 sm:p-5 border-b border-stone-100 shrink-0">
              <div>
                <h2 className="text-lg font-bold text-stone-800 flex items-center gap-2">
                  <History size={20} className="text-indigo-600" />
                  <span>
                    {activeHistoryItem.itemName} — {t.stockHistory || 'Stock History'}
                  </span>
                </h2>
                <p className="text-xs text-stone-500 mt-0.5">{activeHistoryItem.category}</p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    const target = activeHistoryItem;
                    onCloseHistory();
                    openAdjustModal(target, 'ADD', 'ADD');
                  }}
                  className="px-3 py-1.5 text-xs font-semibold bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 flex items-center gap-1"
                >
                  <Plus size={14} />
                  <span>{language === 'ne' ? 'थप' : 'Add'}</span>
                </button>
                <button
                  onClick={() => {
                    const target = activeHistoryItem;
                    onCloseHistory();
                    openAdjustModal(target, 'DEDUCT', 'USED');
                  }}
                  disabled={activeHistoryItem.currentStock <= 0}
                  className="px-3 py-1.5 text-xs font-semibold bg-sky-600 text-white rounded-lg hover:bg-sky-700 flex items-center gap-1 disabled:opacity-40"
                >
                  <ClipboardList size={14} />
                  <span>{language === 'ne' ? 'प्रयोग' : 'Use'}</span>
                </button>
                <button
                  onClick={() => {
                    const target = activeHistoryItem;
                    onCloseHistory();
                    openAdjustModal(target, 'DEDUCT', 'DAMAGED');
                  }}
                  disabled={activeHistoryItem.currentStock <= 0}
                  className="px-3 py-1.5 text-xs font-semibold bg-rose-600 text-white rounded-lg hover:bg-rose-700 flex items-center gap-1 disabled:opacity-40"
                >
                  <Minus size={14} />
                  <span>{language === 'ne' ? 'क्षति' : 'Loss'}</span>
                </button>
                <button
                  onClick={onCloseHistory}
                  className="text-stone-400 hover:text-stone-600 p-1 ml-1"
                >
                  <X size={20} />
                </button>
              </div>
            </div>

            {/* 4 Mini Summary Pills */}
            {(() => {
              const { totalHad, damagedLost, used, current, stockValue, unitPrice } =
                computeTotals(activeHistoryItem);
              return (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 bg-stone-50 border-b border-stone-200 shrink-0">
                  <div className="bg-white p-3 rounded-xl border border-stone-200">
                    <div className="text-[11px] font-semibold text-stone-500">
                      {t.totalStockHad || 'Total Had'}
                    </div>
                    <div className="text-base font-bold text-stone-800 tabular-nums mt-0.5">
                      {formatNumber(totalHad)} {activeHistoryItem.unit}
                    </div>
                  </div>
                  <div className="bg-white p-3 rounded-xl border border-rose-200">
                    <div className="text-[11px] font-semibold text-rose-600">
                      {t.damagedOrLost || 'Damaged / Lost'}
                    </div>
                    <div className="text-base font-bold text-rose-600 tabular-nums mt-0.5">
                      {formatNumber(damagedLost)} {activeHistoryItem.unit}
                    </div>
                  </div>
                  <div className="bg-white p-3 rounded-xl border border-sky-200">
                    <div className="text-[11px] font-semibold text-sky-700">
                      {t.usedStockLabel || 'Used'}
                    </div>
                    <div className="text-base font-bold text-sky-700 tabular-nums mt-0.5">
                      {formatNumber(used)} {activeHistoryItem.unit}
                    </div>
                  </div>
                  <div className="bg-white p-3 rounded-xl border border-emerald-200">
                    <div className="text-[11px] font-semibold text-emerald-700">
                      {t.remainingInStock || 'In Stock Now'}
                    </div>
                    <div className="text-base font-extrabold text-emerald-700 tabular-nums mt-0.5">
                      {formatNumber(current)} {activeHistoryItem.unit}
                    </div>
                    {stockValue > 0 && (
                      <div className="text-[11px] text-stone-500 tabular-nums">
                        {formatCurrency(stockValue)} ({language === 'ne' ? 'औसत' : 'Avg'}: {formatCurrency(unitPrice)})
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}

            <div className="flex-1 overflow-auto p-4 space-y-5">
              {/* Active Stock Lots by Price */}
              {(() => {
                const { activeLots, stockValue, unitPrice, current } = computeTotals(activeHistoryItem);
                if (activeLots.length === 0) return null;
                return (
                  <div className="rounded-xl border border-indigo-200/80 overflow-hidden">
                    <div className="bg-indigo-50/70 px-3.5 py-2 border-b border-indigo-200/70 flex items-center justify-between">
                      <span className="text-xs font-bold text-indigo-800 flex items-center gap-1.5">
                        <Layers size={14} />
                        <span>
                          {language === 'ne'
                            ? 'मूल्य अनुसार स्टक लट विवरण (Active Stock Lots by Price)'
                            : 'Active Stock Lots by Purchase Price'}
                        </span>
                      </span>
                      <span className="text-xs font-semibold text-indigo-700 tabular-nums">
                        {language === 'ne' ? 'औसत दर' : 'Avg Rate'}: {formatCurrency(unitPrice)}/{activeHistoryItem.unit}
                      </span>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs [&_th]:border [&_th]:border-stone-200 [&_td]:border [&_td]:border-stone-200">
                        <thead>
                          <tr className="bg-stone-50 text-stone-600 font-semibold">
                            <th className="p-2">{t.dateBS}</th>
                            <th className="p-2 text-right">{language === 'ne' ? 'प्रति एकाइ दर' : 'Unit Rate'}</th>
                            <th className="p-2 text-right">{language === 'ne' ? 'सुरुको मात्रा' : 'Initial Qty'}</th>
                            <th className="p-2 text-right">{language === 'ne' ? 'हाल बाँकी' : 'Remaining'}</th>
                            <th className="p-2 text-right">{language === 'ne' ? 'हालको मूल्य' : 'Current Value'}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {activeLots.map((lot: InventoryLot) => (
                            <tr key={lot.id} className="hover:bg-stone-50">
                              <td className="p-2 text-stone-600 whitespace-nowrap">
                                {lot.dateBS ? formatDate(lot.dateBS) : '—'}
                              </td>
                              <td className="p-2 text-right font-semibold text-stone-800 tabular-nums">
                                {formatCurrency(lot.unitPrice)} / {activeHistoryItem.unit}
                              </td>
                              <td className="p-2 text-right text-stone-500 tabular-nums">
                                {formatNumber(lot.initialQty)} {activeHistoryItem.unit}
                              </td>
                              <td className="p-2 text-right font-bold text-emerald-700 tabular-nums">
                                {formatNumber(lot.remainingQty)} {activeHistoryItem.unit}
                              </td>
                              <td className="p-2 text-right font-semibold text-stone-800 tabular-nums">
                                {formatCurrency(Math.round(lot.remainingQty * lot.unitPrice * 100) / 100)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr className="bg-stone-50 font-bold text-stone-800">
                            <td colSpan={3} className="p-2 text-right">
                              {language === 'ne' ? 'जम्मा सक्रिय स्टक' : 'Total Active Stock'}
                            </td>
                            <td className="p-2 text-right text-emerald-700 tabular-nums">
                              {formatNumber(current)} {activeHistoryItem.unit}
                            </td>
                            <td className="p-2 text-right tabular-nums">{formatCurrency(stockValue)}</td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </div>
                );
              })()}

              {/* Chronological Adjustment History Table */}
              <div>
                <h3 className="text-xs font-bold text-stone-600 uppercase tracking-wider mb-2">
                  {language === 'ne' ? 'थप / घटाउ र क्षति इतिहास' : 'Adjustment & Loss History'}
                </h3>
                <table className="w-full text-left border-collapse min-w-[680px] [&_th]:border [&_th]:border-stone-200 [&_td]:border [&_td]:border-stone-200">
                  <thead>
                    <tr className="bg-stone-50 text-stone-600 text-xs font-semibold">
                      <th className="p-2.5">{t.dateBS}</th>
                      <th className="p-2.5">{t.reasonType || 'Type'}</th>
                      <th className="p-2.5">{t.reasonDetailsLabel || 'Reason'}</th>
                      <th className="p-2.5 text-right">{t.previousStockLabel || 'Previous'}</th>
                      <th className="p-2.5 text-right">{t.changeQtyLabel || 'Change'}</th>
                      <th className="p-2.5 text-right">{language === 'ne' ? 'दर / रकम' : 'Rate / Value'}</th>
                      <th className="p-2.5 text-right">{t.newStockLabel || 'Remaining'}</th>
                      <th className="p-2.5 text-center">{t.actions}</th>
                    </tr>
                  </thead>
                  <tbody className="text-sm">
                    {activeHistoryLogs.map((log) => {
                      const badge = getReasonBadge(log.reasonCategory, t);
                      const isAdd = log.actionType === 'ADD';
                      const val =
                        Number(log.totalValue) ||
                        Number(log.lossValue) ||
                        (Number(log.unitPrice) || 0) * log.quantity;
                      return (
                        <tr key={log.id} className="hover:bg-stone-50">
                          <td className="p-2.5 text-stone-600 whitespace-nowrap">
                            {formatDate(log.dateBS)}
                          </td>
                          <td className="p-2.5 whitespace-nowrap">
                            <span
                              className={`inline-flex px-2 py-0.5 rounded-md text-xs font-semibold border ${badge.cls}`}
                            >
                              {badge.label}
                            </span>
                          </td>
                          <td className="p-2.5 text-stone-700">{log.reason}</td>
                          <td className="p-2.5 text-right text-stone-500 tabular-nums whitespace-nowrap">
                            {formatNumber(log.previousStock)} {log.unit}
                          </td>
                          <td
                            className={`p-2.5 text-right font-bold tabular-nums whitespace-nowrap ${
                              isAdd ? 'text-emerald-700' : 'text-rose-600'
                            }`}
                          >
                            {isAdd ? '+' : '-'}
                            {formatNumber(log.quantity)} {log.unit}
                          </td>
                          <td className="p-2.5 text-right tabular-nums whitespace-nowrap">
                            {Number(log.unitPrice) > 0 || val > 0 ? (
                              <div>
                                <div className="font-semibold text-stone-800">{formatCurrency(val)}</div>
                                {Number(log.unitPrice) > 0 && (
                                  <div className="text-[11px] text-stone-500">
                                    @ {formatCurrency(Number(log.unitPrice))}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span className="text-stone-400">—</span>
                            )}
                          </td>
                          <td className="p-2.5 text-right font-semibold text-stone-800 tabular-nums whitespace-nowrap">
                            {formatNumber(log.newStock)} {log.unit}
                          </td>
                          <td className="p-2.5 text-center whitespace-nowrap">
                            {log.reasonCategory !== 'INITIAL' ? (
                              <button
                                onClick={() => {
                                  setRevertError(null);
                                  setConfirmRevertLog(log);
                                }}
                                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold text-stone-600 hover:text-rose-700 hover:bg-rose-50 border border-stone-200 rounded-lg"
                              >
                                <RotateCcw size={12} />
                                <span>{language === 'ne' ? 'फिर्ता' : 'Undo'}</span>
                              </button>
                            ) : (
                              <span className="text-xs text-stone-400">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                    {activeHistoryLogs.length === 0 && (
                      <tr>
                        <td colSpan={8} className="p-8 text-center text-stone-500">
                          {language === 'ne'
                            ? 'यो सामग्रीको कुनै थप/घटाउ इतिहास छैन।'
                            : 'No stock adjustment history recorded for this item yet.'}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 4: Revert Log Entry Confirmation */}
      {confirmRevertLog && (
        <div className="fixed inset-0 bg-stone-900/60 flex items-center justify-center p-4 z-[60]">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center gap-3 text-amber-700">
              <div className="p-2.5 rounded-xl bg-amber-100">
                <RotateCcw size={20} />
              </div>
              <h3 className="text-lg font-bold text-stone-800">
                {t.revertAdjustment || 'Undo Stock Adjustment'}
              </h3>
            </div>
            <p className="text-sm text-stone-600 leading-relaxed">
              {language === 'ne'
                ? `के तपाईं "${confirmRevertLog.itemName}" को (${confirmRevertLog.actionType === 'ADD' ? '+' : '-'}${formatNumber(confirmRevertLog.quantity)} ${confirmRevertLog.unit}) इन्ट्री फिर्ता गर्न चाहनुहुन्छ? स्टक संख्या र दर स्वतः पहिलेकै अवस्थामा फर्कनेछ।`
                : `Revert this (${confirmRevertLog.actionType === 'ADD' ? '+' : '-'}${formatNumber(confirmRevertLog.quantity)} ${confirmRevertLog.unit}) entry for "${confirmRevertLog.itemName}"? Current stock and lot prices will be adjusted automatically.`}
            </p>
            {revertError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
                {revertError}
              </div>
            )}
            <div className="flex justify-end gap-3 pt-2">
              <button
                onClick={() => setConfirmRevertLog(null)}
                disabled={Boolean(revertingLogId)}
                className="px-4 py-2 rounded-xl text-sm font-medium text-stone-600 hover:bg-stone-100"
              >
                {t.cancel}
              </button>
              <button
                onClick={onConfirmRevertLog}
                disabled={Boolean(revertingLogId)}
                className="px-4 py-2 rounded-xl text-sm font-semibold bg-amber-600 hover:bg-amber-700 text-white disabled:opacity-60"
              >
                {revertingLogId
                  ? language === 'ne'
                    ? 'फिर्ता हुँदैछ...'
                    : 'Reverting...'
                  : language === 'ne'
                  ? 'हो, फिर्ता गर्नुहोस्'
                  : 'Yes, Undo Entry'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 5: Delete Inventory Item Confirmation */}
      {deleteTargetItem && (
        <div className="fixed inset-0 bg-stone-900/60 flex items-center justify-center p-4 z-[60]">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center gap-3 text-rose-700">
              <div className="p-2.5 rounded-xl bg-rose-100">
                <Trash2 size={20} />
              </div>
              <h3 className="text-lg font-bold text-stone-800">{t.delete}</h3>
            </div>
            <p className="text-sm text-stone-600 leading-relaxed">
              {language === 'ne'
                ? `के तपाईं पक्का "${deleteTargetItem.itemName}" र यसको सम्पूर्ण स्टक इतिहास मेटाउन चाहनुहुन्छ?`
                : `Are you sure you want to delete "${deleteTargetItem.itemName}" and all of its stock history?`}
            </p>
            <div className="flex justify-end gap-3 pt-2">
              <button
                onClick={() => setDeleteTargetItem(null)}
                disabled={isDeletingItem}
                className="px-4 py-2 rounded-xl text-sm font-medium text-stone-600 hover:bg-stone-100"
              >
                {t.cancel}
              </button>
              <button
                onClick={onConfirmDeleteItem}
                disabled={isDeletingItem}
                className="px-4 py-2 rounded-xl text-sm font-semibold bg-rose-600 hover:bg-rose-700 text-white disabled:opacity-60"
              >
                {isDeletingItem
                  ? language === 'ne'
                    ? 'मेटाउँदैछ...'
                    : 'Deleting...'
                  : t.delete}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
