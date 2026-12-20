import React from 'react';
import {
  Plus,
  Minus,
  Save,
  X,
  PackageX,
  ClipboardList,
  AlertCircle,
  Layers,
} from 'lucide-react';
import { InventoryItem, InventoryLogReason, InventoryLot } from '../../types';
import NepaliDatePicker from '../NepaliDatePicker';
import { AdjustMode } from './inventoryUtils';

export interface AdjustFormState {
  reasonCategory: InventoryLogReason;
  quantity: string;
  dateBS: string;
  reason: string;
  unitPrice: string;
  totalAmount: string;
  selectedLotId: string;
  expiryDateBS: string;
}

export interface AdjustPreviewState {
  cur: number;
  projectedQty: number;
  valueImpact: number;
  projectedAvg: number;
  activeLots: InventoryLot[];
}

interface InventoryAdjustModalProps {
  isOpen: boolean;
  adjustTarget: InventoryItem | null;
  adjustPreview: AdjustPreviewState | null;
  adjustMode: AdjustMode;
  setAdjustMode: React.Dispatch<React.SetStateAction<AdjustMode>>;
  adjustForm: AdjustFormState;
  setAdjustForm: React.Dispatch<React.SetStateAction<AdjustFormState>>;
  adjustError: string | null;
  setAdjustError: React.Dispatch<React.SetStateAction<string | null>>;
  isSavingAdjust: boolean;
  inventory: InventoryItem[];
  quickReasonChips: string[];
  onClose: () => void;
  onSelectAdjustItem: (itemId: string) => void;
  onAddPricingChange: (field: 'quantity' | 'unitPrice' | 'totalAmount', val: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  language: 'en' | 'ne';
  t: any;
  formatDate: (dateBS: string) => string;
  formatNumber: (val: number) => string;
  formatCurrency: (val: number) => string;
}

export default function InventoryAdjustModal({
  isOpen,
  adjustTarget,
  adjustPreview,
  adjustMode,
  setAdjustMode,
  adjustForm,
  setAdjustForm,
  adjustError,
  setAdjustError,
  isSavingAdjust,
  inventory,
  quickReasonChips,
  onClose,
  onSelectAdjustItem,
  onAddPricingChange,
  onSubmit,
  language,
  t,
  formatDate,
  formatNumber,
  formatCurrency,
}: InventoryAdjustModalProps) {
  if (!isOpen || !adjustTarget || !adjustPreview) return null;

  return (
    <div className="fixed inset-0 bg-stone-900/50 flex items-center justify-center p-3 sm:p-4 z-50">
      <div className="bg-white rounded-2xl w-full max-w-xl max-h-[92dvh] flex flex-col shadow-xl overflow-hidden">
        <div className="flex justify-between items-center p-4 sm:p-5 border-b border-stone-100 shrink-0">
          <div>
            <h2 className="text-lg font-bold text-stone-800 flex items-center gap-2">
              {adjustMode === 'ADD' ? (
                <span className="p-1.5 rounded-lg bg-emerald-100 text-emerald-700">
                  <Plus size={18} />
                </span>
              ) : adjustForm.reasonCategory === 'USED' ? (
                <span className="p-1.5 rounded-lg bg-sky-100 text-sky-700">
                  <ClipboardList size={18} />
                </span>
              ) : (
                <span className="p-1.5 rounded-lg bg-rose-100 text-rose-700">
                  <Minus size={18} />
                </span>
              )}
              <span>
                {adjustMode === 'ADD'
                  ? t.addStockBtn || 'Add Stock'
                  : adjustForm.reasonCategory === 'USED'
                  ? t.useStockBtn || 'Use / Consume Stock'
                  : t.deductStockBtn || 'Deduct / Record Loss'}
              </span>
            </h2>
            <p className="text-xs text-stone-500 mt-0.5 font-medium">{adjustTarget.itemName}</p>
          </div>
          <button
            onClick={onClose}
            className="text-stone-400 hover:text-stone-600 p-1"
          >
            <X size={20} />
          </button>
        </div>

        <form onSubmit={onSubmit} className="p-4 sm:p-6 space-y-4 overflow-y-auto flex-1">
          {/* Item Selector (always lets you switch items cleanly) */}
          <div>
            <label className="block text-xs font-semibold text-stone-600 mb-1">
              {t.selectItemLabel || 'Select Stock Item'}
            </label>
            <select
              value={adjustTarget.id}
              onChange={(e) => onSelectAdjustItem(e.target.value)}
              className="w-full px-3.5 py-2 bg-stone-50 border border-stone-200 rounded-xl text-sm font-semibold text-stone-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              {inventory.map((item) => (
                <option
                  key={item.id}
                  value={item.id}
                  disabled={adjustMode === 'DEDUCT' && item.currentStock <= 0}
                >
                  {item.itemName} ({formatNumber(item.currentStock)} {item.unit})
                </option>
              ))}
            </select>
          </div>

          {/* Mode Switcher */}
          <div className="grid grid-cols-3 gap-1.5 p-1 bg-stone-100 rounded-xl">
            <button
              type="button"
              onClick={() => {
                setAdjustMode('ADD');
                setAdjustForm((prev) => ({ ...prev, reasonCategory: 'ADD', reason: '' }));
                setAdjustError(null);
              }}
              className={`py-2 rounded-lg text-xs sm:text-sm font-semibold transition-all flex items-center justify-center gap-1 ${
                adjustMode === 'ADD'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <Plus size={14} />
              <span>{language === 'ne' ? 'स्टक थप' : 'Add'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setAdjustMode('DEDUCT');
                setAdjustForm((prev) => ({
                  ...prev,
                  reasonCategory: 'USED',
                  reason: '',
                }));
                setAdjustError(null);
              }}
              className={`py-2 rounded-lg text-xs sm:text-sm font-semibold transition-all flex items-center justify-center gap-1 ${
                adjustMode === 'DEDUCT' && adjustForm.reasonCategory === 'USED'
                  ? 'bg-sky-600 text-white shadow-xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <ClipboardList size={14} />
              <span>{language === 'ne' ? 'प्रयोग / खपत' : 'Use'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setAdjustMode('DEDUCT');
                setAdjustForm((prev) => ({
                  ...prev,
                  reasonCategory: 'DAMAGED',
                  reason: '',
                }));
                setAdjustError(null);
              }}
              className={`py-2 rounded-lg text-xs sm:text-sm font-semibold transition-all flex items-center justify-center gap-1 ${
                adjustMode === 'DEDUCT' && adjustForm.reasonCategory !== 'USED'
                  ? 'bg-rose-600 text-white shadow-xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <PackageX size={14} />
              <span>{language === 'ne' ? 'क्षति / हरायो' : 'Loss'}</span>
            </button>
          </div>

          {/* Live Stock & Valuation Preview Strip */}
          <div
            className={`p-3.5 rounded-xl border flex flex-wrap items-center justify-between gap-2 text-sm ${
              adjustMode === 'ADD'
                ? 'bg-emerald-50/70 border-emerald-200'
                : adjustForm.reasonCategory === 'USED'
                ? 'bg-sky-50/70 border-sky-200'
                : 'bg-rose-50/70 border-rose-200'
            }`}
          >
            <div>
              <span className="text-stone-600 text-xs block">
                {t.remainingInStock || 'Current Stock'}
              </span>
              <span className="font-bold text-stone-800 tabular-nums">
                {formatNumber(adjustPreview.cur)} {adjustTarget.unit}
              </span>
            </div>
            <div className="text-stone-400 font-bold">→</div>
            <div>
              <span className="text-stone-600 text-xs block">
                {adjustMode === 'ADD'
                  ? language === 'ne'
                    ? 'थपेपछि जम्मा'
                    : 'After Addition'
                  : language === 'ne'
                  ? 'घटाएपछि बाँकी'
                  : 'After Deduction'}
              </span>
              <span
                className={`font-extrabold tabular-nums ${
                  adjustMode === 'ADD'
                    ? 'text-emerald-700'
                    : adjustForm.reasonCategory === 'USED'
                    ? 'text-sky-700'
                    : 'text-rose-700'
                }`}
              >
                {formatNumber(adjustPreview.projectedQty)} {adjustTarget.unit}
              </span>
            </div>
            {adjustPreview.valueImpact > 0 && (
              <div className="text-right">
                <span className="text-stone-600 text-xs block">
                  {adjustMode === 'ADD'
                    ? language === 'ne'
                      ? 'खरिद मूल्य'
                      : 'Added Value'
                    : adjustForm.reasonCategory === 'USED'
                    ? language === 'ne'
                      ? 'प्रयोग मूल्य'
                      : 'Usage Value'
                    : t.totalLossValue || 'Est. Loss'}
                </span>
                <span
                  className={`font-bold tabular-nums ${
                    adjustMode === 'ADD'
                      ? 'text-emerald-700'
                      : adjustForm.reasonCategory === 'USED'
                      ? 'text-sky-700'
                      : 'text-rose-700'
                  }`}
                >
                  {formatCurrency(adjustPreview.valueImpact)}
                </span>
              </div>
            )}
          </div>

          {adjustError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm font-medium flex items-center gap-2">
              <AlertCircle size={16} />
              <span>{adjustError}</span>
            </div>
          )}

          {/* Deduction Reason Category (shown when deducting) */}
          {adjustMode === 'DEDUCT' && (
            <div>
              <label className="block text-sm font-semibold text-stone-700 mb-2">
                {t.reasonType || 'Reason Type'} *
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {(
                  [
                    { id: 'USED', label: t.reasonUsed || 'Used / Consumed' },
                    { id: 'DAMAGED', label: t.reasonDamaged || 'Damaged' },
                    { id: 'LOST', label: t.reasonLost || 'Lost / Missing' },
                    { id: 'EXPIRED', label: t.reasonExpired || 'Expired' },
                    { id: 'OTHER_DEDUCT', label: t.reasonOther || 'Other' },
                  ] as const
                ).map((opt) => {
                  const active = adjustForm.reasonCategory === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        setAdjustForm((prev) => ({ ...prev, reasonCategory: opt.id }))
                      }
                      className={`px-3 py-2 rounded-xl text-xs font-semibold border text-left transition-colors ${
                        active
                          ? opt.id === 'USED'
                            ? 'bg-sky-600 text-white border-sky-600'
                            : 'bg-rose-600 text-white border-rose-600'
                          : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Always show Price Lot selector when deducting & at least 1 lot exists */}
          {adjustMode === 'DEDUCT' && adjustPreview.activeLots.length >= 1 && (
            <div>
              <label className="block text-sm font-semibold text-stone-700 mb-1 flex items-center gap-1.5">
                <Layers size={14} className="text-indigo-600" />
                <span>
                  {language === 'ne'
                    ? 'कुन मूल्य लट (दर) बाट घटाउने?'
                    : 'Select Price Lot / Rate to Deduct From'}
                </span>
              </label>
              <select
                value={adjustForm.selectedLotId}
                onChange={(e) =>
                  setAdjustForm((prev) => ({ ...prev, selectedLotId: e.target.value }))
                }
                className="w-full px-3.5 py-2 bg-indigo-50/50 border border-indigo-200 rounded-xl text-sm font-medium text-stone-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="FIFO">
                  {language === 'ne'
                    ? 'स्वतः पहिले आएको पहिले (FIFO - पुरानो दरबाट)'
                    : 'Auto (FIFO — Oldest Lot First)'}
                </option>
                {adjustPreview.activeLots.map((lot) => (
                  <option key={lot.id} value={lot.id}>
                    {lot.dateBS ? `${formatDate(lot.dateBS)} · ` : ''}
                    {language === 'ne' ? 'दर' : 'Rate'}: {formatCurrency(lot.unitPrice)}/{adjustTarget.unit} ·{' '}
                    {language === 'ne' ? 'बाँकी' : 'Rem'}: {formatNumber(lot.remainingQty)} {adjustTarget.unit}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Quantity & Date */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-stone-700 mb-1">
                {language === 'ne'
                  ? `मात्रा (${adjustTarget.unit})`
                  : `Quantity (${adjustTarget.unit})`}{' '}
                *
              </label>
              <input
                type="number"
                min="0.01"
                step="any"
                max={adjustMode === 'DEDUCT' ? adjustTarget.currentStock : undefined}
                value={adjustForm.quantity}
                onChange={(e) => onAddPricingChange('quantity', e.target.value)}
                placeholder="0"
                required
                className="w-full px-4 py-2 border border-stone-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-stone-700 mb-1">
                {t.dateBS} *
              </label>
              <NepaliDatePicker
                value={adjustForm.dateBS}
                onChange={(val) => setAdjustForm((prev) => ({ ...prev, dateBS: val }))}
              />
            </div>
          </div>

          {/* Existing Price Lots preview + Variable Unit Price in ADD mode */}
          {adjustMode === 'ADD' && (
            <div className="p-3.5 rounded-xl bg-indigo-50/50 border border-indigo-200/80 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-indigo-800 flex items-center gap-1.5">
                  <Layers size={14} />
                  <span>
                    {language === 'ne'
                      ? 'यो पटकको खरिद दर / नयाँ मूल्य लट'
                      : 'Purchase Rate / New Price Lot'}
                  </span>
                </span>
                {adjustPreview.activeLots.length > 0 && (
                  <span className="text-[11px] font-semibold text-indigo-700">
                    {language === 'ne'
                      ? `हाल ${adjustPreview.activeLots.length} लट सक्रिय`
                      : `${adjustPreview.activeLots.length} active lot(s)`}
                  </span>
                )}
              </div>

              {adjustPreview.activeLots.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {adjustPreview.activeLots.map((lot) => (
                    <span
                      key={lot.id}
                      className="text-[11px] px-2 py-0.5 rounded-md bg-white border border-indigo-200 text-stone-700 tabular-nums"
                    >
                      {formatNumber(lot.remainingQty)} {adjustTarget.unit} @ {formatCurrency(lot.unitPrice)}
                    </span>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-stone-600 mb-1">
                    {t.unitPrice} (/{adjustTarget.unit})
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={adjustForm.unitPrice}
                    onChange={(e) => onAddPricingChange('unitPrice', e.target.value)}
                    placeholder="0"
                    className="w-full px-3 py-2 bg-white border border-stone-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-600 mb-1">
                    {language === 'ne' ? 'जम्मा रकम (Rs.)' : 'Total Cost (Rs.)'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={adjustForm.totalAmount}
                    onChange={(e) => onAddPricingChange('totalAmount', e.target.value)}
                    placeholder="0"
                    className="w-full px-3 py-2 bg-white border border-stone-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-600 mb-1">
                    {t.expiryDate}
                  </label>
                  <NepaliDatePicker
                    value={adjustForm.expiryDateBS}
                    onChange={(val) =>
                      setAdjustForm((prev) => ({ ...prev, expiryDateBS: val }))
                    }
                  />
                </div>
              </div>
            </div>
          )}

          {/* Reason / Notes with quick chips */}
          <div>
            <label className="block text-sm font-medium text-stone-700 mb-1.5">
              {t.reasonDetailsLabel || 'Reason / Explanation'}{' '}
              {adjustMode === 'DEDUCT' ? '*' : `(${language === 'ne' ? 'ऐच्छिक' : 'Optional'})`}
            </label>
            <div className="flex flex-wrap gap-1.5 mb-2">
              {quickReasonChips.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => setAdjustForm((prev) => ({ ...prev, reason: chip }))}
                  className={`px-2.5 py-1 rounded-lg text-xs border transition-colors ${
                    adjustForm.reason === chip
                      ? 'bg-stone-800 text-white border-stone-800'
                      : 'bg-stone-50 text-stone-600 border-stone-200 hover:bg-stone-100'
                  }`}
                >
                  {chip}
                </button>
              ))}
            </div>
            <textarea
              rows={2}
              value={adjustForm.reason}
              onChange={(e) =>
                setAdjustForm((prev) => ({ ...prev, reason: e.target.value }))
              }
              placeholder={
                t.reasonDetailsPlaceholder ||
                'Explain why stock is being adjusted...'
              }
              required={adjustMode === 'DEDUCT'}
              className="w-full px-3.5 py-2 border border-stone-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div className="pt-2 flex justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 text-stone-600 font-medium hover:bg-stone-100 rounded-xl transition-colors"
            >
              {t.cancel}
            </button>
            <button
              type="submit"
              disabled={isSavingAdjust}
              className={`flex items-center gap-2 px-5 py-2.5 text-white font-semibold rounded-xl transition-colors disabled:opacity-60 ${
                adjustMode === 'ADD'
                  ? 'bg-emerald-600 hover:bg-emerald-700'
                  : adjustForm.reasonCategory === 'USED'
                  ? 'bg-sky-600 hover:bg-sky-700'
                  : 'bg-rose-600 hover:bg-rose-700'
              }`}
            >
              <Save size={17} />
              <span>
                {isSavingAdjust
                  ? t.saving || 'Saving...'
                  : adjustMode === 'ADD'
                  ? t.addStockBtn || 'Add Stock'
                  : adjustForm.reasonCategory === 'USED'
                  ? language === 'ne'
                    ? 'प्रयोग दर्ता गर्नुहोस्'
                    : 'Record Usage'
                  : language === 'ne'
                  ? 'घटाएर सुरक्षित गर्नुहोस्'
                  : 'Confirm Deduction'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
