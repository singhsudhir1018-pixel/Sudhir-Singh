import React from 'react';
import { X, AlertCircle } from 'lucide-react';
import { Batch, LivestockSpecies, Party } from '../../types';
import NepaliDatePicker from '../NepaliDatePicker';
import { SpeciesMeta } from './livestockUtils';

export interface LivestockBatchFormState {
  species: LivestockSpecies;
  batchName: string;
  supplierId: string;
  supplierName: string;
  startDateBS: string;
  initialCount: string;
  unitPrice: string;
  purchaseTotalCost: string;
  status: 'ACTIVE' | 'COMPLETED';
  notes: string;
  addCreditDueToSupplier: boolean;
  paymentMethod: 'CASH' | 'BANK' | 'WALLET';
}

interface LivestockBatchModalProps {
  isOpen: boolean;
  onClose: () => void;
  editingBatch: Batch | null;
  batchForm: LivestockBatchFormState;
  setBatchForm: React.Dispatch<React.SetStateAction<LivestockBatchFormState>>;
  batchError: string | null;
  isSavingBatch: boolean;
  speciesList: SpeciesMeta[];
  batches: Batch[];
  suppliers: Party[];
  onNumberChange: (field: 'initialCount' | 'unitPrice' | 'purchaseTotalCost', val: string) => void;
  onSave: (e: React.FormEvent | null, saveMode?: 'SAVE_ONLY' | 'SAVE_AND_TX') => void;
  language: 'en' | 'ne';
  t: any;
}

export default function LivestockBatchModal({
  isOpen,
  onClose,
  editingBatch,
  batchForm,
  setBatchForm,
  batchError,
  isSavingBatch,
  speciesList,
  batches,
  suppliers,
  onNumberChange,
  onSave,
  language,
  t,
}: LivestockBatchModalProps) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-stone-900/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white rounded-2xl w-full max-w-xl max-h-[92dvh] overflow-y-auto shadow-2xl border border-stone-200">
        <div className="sticky top-0 bg-white z-10 flex items-center justify-between px-5 py-4 border-b border-stone-200">
          <h2 className="text-lg font-bold text-stone-800">
            {editingBatch
              ? t.editLivestockBatch || 'Edit Livestock Batch'
              : t.addLivestockBatch || 'Add Livestock Batch'}
          </h2>
          <button
            onClick={onClose}
            className="p-1.5 text-stone-400 hover:text-stone-600 hover:bg-stone-100 rounded-lg"
          >
            <X size={20} />
          </button>
        </div>

        <form onSubmit={(e) => onSave(e, 'SAVE_ONLY')} className="p-5 space-y-4">
          {batchError && (
            <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-sm rounded-xl flex items-center gap-2">
              <AlertCircle size={16} className="shrink-0" />
              <span>{batchError}</span>
            </div>
          )}

          {/* Species Selector */}
          <div>
            <label className="block text-xs font-semibold text-stone-600 mb-2">
              {t.species || 'Animal / Bird Type'} *
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {speciesList.map((sp) => {
                const selected = batchForm.species === sp.id;
                return (
                  <button
                    type="button"
                    key={sp.id}
                    onClick={() => {
                      setBatchForm((prev) => {
                        const nextNum =
                          batches.filter((b) => (b.species || 'OTHER') === sp.id).length + 1;
                        const isDefaultName =
                          !editingBatch &&
                          (!prev.batchName ||
                            speciesList.some(
                              (m) =>
                                prev.batchName.startsWith(m.defaultBatchNe) ||
                                prev.batchName.startsWith(m.defaultBatchEn)
                            ));
                        return {
                          ...prev,
                          species: sp.id,
                          batchName: isDefaultName
                            ? `${language === 'ne' ? sp.defaultBatchNe : sp.defaultBatchEn} #${nextNum}`
                            : prev.batchName,
                        };
                      });
                    }}
                    className={`px-2.5 py-2 rounded-xl border text-xs font-semibold text-left transition-colors ${
                      selected
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                    }`}
                  >
                    {language === 'ne' ? sp.labelNe : sp.labelEn}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-stone-600 mb-1.5">
                {t.batchName || 'Batch / Group Name'} *
              </label>
              <input
                type="text"
                required
                value={batchForm.batchName}
                onChange={(e) => setBatchForm({ ...batchForm, batchName: e.target.value })}
                className="w-full px-3.5 py-2.5 border border-stone-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                placeholder={language === 'ne' ? 'जस्तै: ब्रोइलर चल्ला लट #१' : 'e.g., Broiler Batch #1'}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-600 mb-1.5">
                {t.date || 'Date (B.S.)'} *
              </label>
              <NepaliDatePicker
                value={batchForm.startDateBS}
                onChange={(d) => setBatchForm({ ...batchForm, startDateBS: d })}
              />
            </div>
          </div>

          {/* Supplier selection */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-stone-600 mb-1.5">
                {t.purchasedFromSupplier || 'Purchased From (Supplier)'}
              </label>
              <select
                value={batchForm.supplierId}
                onChange={(e) => {
                  const sup = suppliers.find((s) => s.id === e.target.value);
                  setBatchForm({
                    ...batchForm,
                    supplierId: e.target.value,
                    supplierName: sup ? sup.name : batchForm.supplierName,
                  });
                }}
                className="w-full px-3.5 py-2.5 border border-stone-200 rounded-xl text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              >
                <option value="">
                  {language === 'ne'
                    ? '-- आपूर्तिकर्ता छान्नुहोस् (वा तल लेख्नुहोस्) --'
                    : '-- Select Supplier (or type below) --'}
                </option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-600 mb-1.5">
                {language === 'ne'
                  ? 'सप्लायर / ह्याचरीको नाम (ऐच्छिक)'
                  : 'Supplier / Hatchery Name (Optional)'}
              </label>
              <input
                type="text"
                value={batchForm.supplierName}
                onChange={(e) => setBatchForm({ ...batchForm, supplierName: e.target.value })}
                placeholder={language === 'ne' ? 'जस्तै: श्रीकृष्ण ह्याचरी' : 'e.g., Kathmandu Hatchery'}
                className="w-full px-3.5 py-2.5 border border-stone-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              />
            </div>
          </div>

          {/* Counts & Cost */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-stone-600 mb-1.5">
                {t.initialQuantity || 'Purchased Qty'} *
              </label>
              <input
                type="number"
                min="0"
                required
                value={batchForm.initialCount}
                onChange={(e) => onNumberChange('initialCount', e.target.value)}
                placeholder="500"
                className="w-full px-3.5 py-2.5 border border-stone-200 rounded-xl text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-600 mb-1.5">
                {t.unitCost || 'Cost per Unit (Rs.)'}
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={batchForm.unitPrice}
                onChange={(e) => onNumberChange('unitPrice', e.target.value)}
                placeholder="65"
                className="w-full px-3.5 py-2.5 border border-stone-200 rounded-xl text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-600 mb-1.5">
                {t.totalCost || 'Total Purchase Cost (Rs.)'}
              </label>
              <input
                type="number"
                min="0"
                value={batchForm.purchaseTotalCost}
                onChange={(e) => onNumberChange('purchaseTotalCost', e.target.value)}
                placeholder="32500"
                className="w-full px-3.5 py-2.5 border border-stone-200 rounded-xl text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              />
            </div>
          </div>

          {!editingBatch && Number(batchForm.purchaseTotalCost) > 0 && (
            <div className="p-3.5 bg-stone-50 border border-stone-200 rounded-xl space-y-3">
              <div>
                <div className="text-xs font-bold text-stone-700 mb-1.5">
                  {language === 'ne'
                    ? 'भुक्तानी माध्यम (यदि Transaction मा थप्ने हो भने):'
                    : 'Payment Account (if clicking "Save & Add to Transaction"):'}
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(['CASH', 'BANK', 'WALLET'] as const).map((pm) => (
                    <button
                      type="button"
                      key={pm}
                      onClick={() => setBatchForm({ ...batchForm, paymentMethod: pm })}
                      className={`py-1.5 px-2 rounded-lg text-xs font-semibold border transition-colors ${
                        batchForm.paymentMethod === pm
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-white text-stone-600 border-stone-200 hover:bg-stone-100'
                      }`}
                    >
                      {pm === 'CASH'
                        ? t.cash || 'Cash'
                        : pm === 'BANK'
                        ? t.bank || 'Bank'
                        : t.wallet || 'Wallet'}
                    </button>
                  ))}
                </div>
              </div>

              {batchForm.supplierId && (
                <label className="flex items-start gap-2.5 pt-2 border-t border-stone-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={batchForm.addCreditDueToSupplier}
                    onChange={(e) =>
                      setBatchForm({ ...batchForm, addCreditDueToSupplier: e.target.checked })
                    }
                    className="mt-0.5 rounded border-stone-400 text-amber-600 focus:ring-amber-500"
                  />
                  <span className="text-xs text-stone-700 leading-relaxed">
                    <strong className="text-amber-800">
                      {language === 'ne'
                        ? 'उधारो हो (भुक्तानी बाँकी)? '
                        : 'Bought on Credit (Unpaid)? '}
                    </strong>
                    {language === 'ne'
                      ? 'आपूर्तिकर्ताको "तिर्न बाँकी" खातामा मात्र जोड्नुहोस् र तल "सेभ मात्र गर्नुहोस्" थिच्नुहोस् (Transaction मा नराख्ने, नगद/बैंक ब्यालेन्स बिग्रँदैन)। पछि पैसा तिर्दा मात्र Transaction मा देखिनेछ।'
                      : 'Add to Supplier Payable (Khata) only and click "Save Only" below (keeps Transactions & Cash/Bank balance clean until paid).'}
                  </span>
                </label>
              )}
            </div>
          )}

          {editingBatch && (
            <div>
              <label className="block text-xs font-semibold text-stone-600 mb-1.5">
                {t.status || 'Status'}
              </label>
              <select
                value={batchForm.status}
                onChange={(e) =>
                  setBatchForm({ ...batchForm, status: e.target.value as 'ACTIVE' | 'COMPLETED' })
                }
                className="w-full px-3.5 py-2.5 border border-stone-200 rounded-xl text-sm bg-white"
              >
                <option value="ACTIVE">{t.active || 'Active'}</option>
                <option value="COMPLETED">{t.completed || 'Completed'}</option>
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-stone-600 mb-1.5">
              {t.notes || 'Notes'}
            </label>
            <textarea
              rows={2}
              value={batchForm.notes}
              onChange={(e) => setBatchForm({ ...batchForm, notes: e.target.value })}
              className="w-full px-3.5 py-2 border border-stone-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              placeholder={
                language === 'ne' ? 'जाति, उमेर वा अन्य विवरण...' : 'Breed, age or other details...'
              }
            />
          </div>

          <div className="flex flex-wrap justify-end gap-2.5 pt-3 border-t border-stone-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-stone-200 text-stone-600 font-semibold text-sm hover:bg-stone-50"
            >
              {t.cancel || 'Cancel'}
            </button>
            {editingBatch ? (
              <button
                type="submit"
                disabled={isSavingBatch}
                className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm disabled:opacity-50"
              >
                {isSavingBatch ? t.saving || 'Saving...' : t.save || 'Save'}
              </button>
            ) : (
              <>
                <button
                  type="submit"
                  disabled={isSavingBatch}
                  className="px-4 py-2.5 rounded-xl border border-emerald-600 text-emerald-700 bg-emerald-50 hover:bg-emerald-100 font-semibold text-sm disabled:opacity-50"
                >
                  {isSavingBatch
                    ? t.saving || 'Saving...'
                    : language === 'ne'
                    ? 'सेभ मात्र गर्नुहोस्'
                    : 'Save Only'}
                </button>
                <button
                  type="button"
                  disabled={isSavingBatch || Number(batchForm.purchaseTotalCost) <= 0}
                  onClick={() => onSave(null, 'SAVE_AND_TX')}
                  title={
                    Number(batchForm.purchaseTotalCost) <= 0
                      ? language === 'ne'
                        ? 'पहिले जम्मा खरिद रकम लेख्नुहोस्'
                        : 'Enter Total Purchase Cost first'
                      : ''
                  }
                  className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm disabled:opacity-50"
                >
                  {isSavingBatch
                    ? t.saving || 'Saving...'
                    : language === 'ne'
                    ? 'सेभ र Transaction मा थप्नुहोस्'
                    : 'Save & Add to Transaction'}
                </button>
              </>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
