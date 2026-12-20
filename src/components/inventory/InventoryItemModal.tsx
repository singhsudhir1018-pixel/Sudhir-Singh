import React from 'react';
import { X, Save, AlertCircle } from 'lucide-react';
import CategorySelect from '../CategorySelect';
import NepaliDatePicker from '../NepaliDatePicker';

export interface InventoryItemFormState {
  itemName: string;
  category: string;
  subCategory: string;
  currentStock: string;
  unit: string;
  minThreshold: string;
  unitPrice: string;
  expiryDateBS: string;
}

interface InventoryItemModalProps {
  isOpen: boolean;
  onClose: () => void;
  editingId: string | null;
  editingItemHasMultipleLots: boolean;
  formData: InventoryItemFormState;
  setFormData: React.Dispatch<React.SetStateAction<InventoryItemFormState>>;
  itemError: string | null;
  isSavingItem: boolean;
  onSave: (e: React.FormEvent) => void;
  language: 'en' | 'ne';
  t: any;
}

export default function InventoryItemModal({
  isOpen,
  onClose,
  editingId,
  editingItemHasMultipleLots,
  formData,
  setFormData,
  itemError,
  isSavingItem,
  onSave,
  language,
  t,
}: InventoryItemModalProps) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-stone-900/50 flex items-center justify-center p-3 sm:p-4 z-50">
      <div className="bg-white rounded-2xl w-full max-w-2xl max-h-[92dvh] flex flex-col shadow-xl overflow-hidden">
        <div className="flex justify-between items-center p-4 sm:p-6 border-b border-stone-100 shrink-0">
          <h2 className="text-lg sm:text-xl font-bold text-stone-800">
            {editingId ? t.edit : t.addItem}
          </h2>
          <button
            onClick={onClose}
            className="text-stone-400 hover:text-stone-600 p-1"
          >
            <X size={20} />
          </button>
        </div>

        <form onSubmit={onSave} className="p-4 sm:p-6 space-y-4 overflow-y-auto flex-1">
          {itemError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm font-medium flex items-center gap-2">
              <AlertCircle size={16} />
              <span>{itemError}</span>
            </div>
          )}

          {editingId && editingItemHasMultipleLots && (
            <div className="p-3 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-800 text-xs font-medium leading-relaxed">
              {language === 'ne'
                ? 'यो सामग्री फरक-फरक दरका धेरै लटहरूमा रहेकोले हालको स्टक र औसत दर लट अनुसार स्वतः गणना हुन्छ। नयाँ दरमा थप्न "+ थप" र घटाउन "प्रयोग" वा "क्षति" बटन प्रयोग गर्नुहोस्।'
                : 'This item has multiple price lots. Current stock & weighted average rate are managed per lot — use "+ Add", "Use", or "Loss" buttons to adjust quantities at specific rates.'}
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-stone-700 mb-1">
              {t.itemName}
            </label>
            <input
              type="text"
              value={formData.itemName}
              onChange={(e) => setFormData({ ...formData, itemName: e.target.value })}
              required
              className="w-full px-4 py-2 bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <CategorySelect
            type="INVENTORY"
            selectedCategoryName={formData.category}
            selectedSubCategoryName={formData.subCategory}
            onCategoryChange={(val) => setFormData((prev) => ({ ...prev, category: val }))}
            onSubCategoryChange={(val) =>
              setFormData((prev) => ({ ...prev, subCategory: val }))
            }
            required
          />

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-medium text-stone-700 mb-1">
                {t.currentStock}
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={formData.currentStock}
                disabled={editingItemHasMultipleLots}
                onChange={(e) => setFormData({ ...formData, currentStock: e.target.value })}
                required
                className="w-full px-4 py-2 border border-stone-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:bg-stone-100 disabled:text-stone-500"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-stone-700 mb-1">{t.unit}</label>
              <select
                value={formData.unit}
                onChange={(e) => setFormData({ ...formData, unit: e.target.value })}
                required
                className="w-full px-4 py-2 bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                <option value="kg">kg</option>
                <option value="liter">liter</option>
                <option value="pieces">pieces</option>
                <option value="bags">bags</option>
                <option value="packets">packets</option>
                <option value="bottles">bottles</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-stone-700 mb-1">
                {t.minThreshold}
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={formData.minThreshold}
                onChange={(e) => setFormData({ ...formData, minThreshold: e.target.value })}
                required
                className="w-full px-4 py-2 border border-stone-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-stone-700 mb-1">
                {t.unitPrice} ({language === 'ne' ? 'ऐच्छिक' : 'Optional'})
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={formData.unitPrice}
                disabled={editingItemHasMultipleLots}
                onChange={(e) => setFormData({ ...formData, unitPrice: e.target.value })}
                className="w-full px-4 py-2 border border-stone-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:bg-stone-100 disabled:text-stone-500"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-stone-700 mb-1">
                {t.expiryDate} ({language === 'ne' ? 'ऐच्छिक' : 'Optional'})
              </label>
              <NepaliDatePicker
                value={formData.expiryDateBS}
                onChange={(val) => setFormData({ ...formData, expiryDateBS: val })}
              />
            </div>
          </div>

          <div className="pt-4 flex justify-end space-x-3">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 text-stone-600 font-medium hover:bg-stone-100 rounded-xl transition-colors"
            >
              {t.cancel}
            </button>
            <button
              type="submit"
              disabled={isSavingItem}
              className="flex items-center space-x-2 px-5 py-2.5 bg-emerald-600 text-white font-medium hover:bg-emerald-700 rounded-xl transition-colors disabled:opacity-60"
            >
              <Save size={18} />
              <span>{isSavingItem ? t.saving || 'Saving...' : t.saveEntry}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
