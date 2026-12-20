import React from 'react';
import { X, Edit2, Save, Loader2 } from 'lucide-react';
import { BankAccount, Transaction } from '../../types';
import NepaliDatePicker from '../NepaliDatePicker';
import SearchableCategorySelect from '../SearchableCategorySelect';

interface PartyKhataEditTxFormProps {
  editingTx: Transaction;
  editAmount: string;
  setEditAmount: (val: string) => void;
  editDateBS: string;
  setEditDateBS: (val: string) => void;
  editCategory: string;
  setEditCategory: (val: string) => void;
  editSubCategory: string;
  setEditSubCategory: (val: string) => void;
  editPaymentMethod: string;
  setEditPaymentMethod: (val: string) => void;
  editAccountId: string;
  setEditAccountId: (val: string) => void;
  editNotes: string;
  setEditNotes: (val: string) => void;
  accounts: BankAccount[];
  isSubmitting: boolean;
  submitError: string | null;
  onCancel: () => void;
  onSubmit: (e: React.FormEvent) => void;
  language: 'en' | 'ne';
  t: any;
}

export default function PartyKhataEditTxForm({
  editingTx,
  editAmount,
  setEditAmount,
  editDateBS,
  setEditDateBS,
  editCategory,
  setEditCategory,
  editSubCategory,
  setEditSubCategory,
  editPaymentMethod,
  setEditPaymentMethod,
  editAccountId,
  setEditAccountId,
  editNotes,
  setEditNotes,
  accounts,
  isSubmitting,
  submitError,
  onCancel,
  onSubmit,
  language,
  t,
}: PartyKhataEditTxFormProps) {
  return (
    <form
      onSubmit={onSubmit}
      className="p-5 sm:p-6 bg-blue-50/70 border-b border-blue-200 animate-in slide-in-from-top-3 duration-200 space-y-3"
    >
      <div className="flex items-center justify-between">
        <h4 className="font-bold text-blue-950 text-sm flex items-center space-x-2">
          <Edit2 size={15} className="text-blue-700" />
          <span>
            {language === 'ne' ? 'कारोबार विवरण सम्पादन गर्नुहोस्' : 'Edit Transaction Entry'}
          </span>
        </h4>
        <button
          type="button"
          onClick={onCancel}
          className="text-stone-400 hover:text-stone-700 p-1 rounded-lg"
        >
          <X size={16} />
        </button>
      </div>

      {submitError && (
        <div className="p-3 bg-rose-100 border border-rose-200 text-rose-800 text-xs rounded-xl">
          {submitError}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <label className="block text-xs font-semibold text-stone-700 mb-1">
            {t.amount} (Rs.) *
          </label>
          <input
            type="number"
            required
            min="0.01"
            step="any"
            value={editAmount}
            onChange={(e) => setEditAmount(e.target.value)}
            className="w-full px-3 py-2 bg-white border border-stone-300 rounded-xl text-sm font-bold focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-stone-700 mb-1">
            {t.dateBS}
          </label>
          <NepaliDatePicker value={editDateBS} onChange={(val) => setEditDateBS(val)} />
        </div>

        <div>
          <label className="block text-xs font-semibold text-stone-700 mb-1">
            {t.paymentMethod}
          </label>
          <select
            value={editPaymentMethod}
            onChange={(e) => setEditPaymentMethod(e.target.value)}
            className="w-full px-3 py-2 bg-white border border-stone-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium"
          >
            <option value="CASH">{t.cash}</option>
            <option value="BANK">{t.bankTransfer}</option>
            <option value="WALLET">{t.digitalWallet}</option>
            <option value="CREDIT">{t.creditUdharo}</option>
          </select>
        </div>
      </div>

      {editPaymentMethod !== 'CREDIT' && (
        <div>
          <label className="block text-xs font-semibold text-stone-700 mb-1">
            {language === 'ne' ? 'जम्मा/भुक्तानी हुने खाता' : 'Cash / Bank Account'}
          </label>
          <select
            value={editAccountId}
            onChange={(e) => setEditAccountId(e.target.value)}
            className="w-full px-3 py-2 bg-white border border-stone-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium"
          >
            <option value="">
              {language === 'ne' ? '-- खाता छान्नुहोस् --' : '-- Select Account --'}
            </option>
            {accounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                {acc.name} ({acc.type}) - Rs. {acc.currentBalance?.toLocaleString()}
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="bg-white p-3 rounded-xl border border-blue-200/80">
        <SearchableCategorySelect
          type={editingTx.type}
          selectedCategoryName={editCategory}
          selectedSubCategoryName={editSubCategory}
          onCategoryChange={(val) => setEditCategory(val)}
          onSubCategoryChange={(val) => setEditSubCategory(val)}
          inlineDropdown={true}
        />
      </div>

      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
        <div className="flex-1">
          <label className="block text-xs font-semibold text-stone-700 mb-1">
            {t.notes}
          </label>
          <input
            type="text"
            value={editNotes}
            onChange={(e) => setEditNotes(e.target.value)}
            placeholder={language === 'ne' ? 'कारोबारको कैफियत...' : 'Transaction remarks...'}
            className="w-full px-3 py-2 bg-white border border-stone-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <div className="flex gap-2 shrink-0">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 bg-white border border-stone-300 text-stone-700 font-semibold rounded-xl text-sm hover:bg-stone-50"
          >
            {t.cancel}
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-sm flex items-center space-x-1.5 disabled:opacity-50"
          >
            {isSubmitting ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
            <span>{t.saveEntry}</span>
          </button>
        </div>
      </div>
    </form>
  );
}
