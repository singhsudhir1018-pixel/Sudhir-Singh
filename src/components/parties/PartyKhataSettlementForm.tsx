import React from 'react';
import { Plus, CheckCircle2, Loader2 } from 'lucide-react';
import { BankAccount } from '../../types';
import NepaliDatePicker from '../NepaliDatePicker';
import SearchableCategorySelect from '../SearchableCategorySelect';

interface PartyKhataSettlementFormProps {
  isBuyer: boolean;
  pendingBal: number;
  settleAmount: string;
  setSettleAmount: (val: string) => void;
  settleDateBS: string;
  setSettleDateBS: (val: string) => void;
  settleAccountId: string;
  setSettleAccountId: (val: string) => void;
  setSettlePaymentMethod: (val: string) => void;
  settleCategory: string;
  setSettleCategory: (val: string) => void;
  settleSubCategory: string;
  setSettleSubCategory: (val: string) => void;
  settleNotes: string;
  setSettleNotes: (val: string) => void;
  accounts: BankAccount[];
  isSubmitting: boolean;
  submitError: string | null;
  onSubmit: (e: React.FormEvent) => void;
  language: 'en' | 'ne';
  t: any;
}

export default function PartyKhataSettlementForm({
  isBuyer,
  pendingBal,
  settleAmount,
  setSettleAmount,
  settleDateBS,
  setSettleDateBS,
  settleAccountId,
  setSettleAccountId,
  setSettlePaymentMethod,
  settleCategory,
  setSettleCategory,
  settleSubCategory,
  setSettleSubCategory,
  settleNotes,
  setSettleNotes,
  accounts,
  isSubmitting,
  submitError,
  onSubmit,
  language,
  t,
}: PartyKhataSettlementFormProps) {
  return (
    <form
      onSubmit={onSubmit}
      className="p-5 sm:p-6 bg-emerald-50/50 border-b border-emerald-200 animate-in slide-in-from-top-3 duration-200"
    >
      <h4 className="font-bold text-emerald-950 text-sm mb-1 flex items-center space-x-2">
        <Plus size={16} className="text-emerald-700" />
        <span>
          {isBuyer
            ? language === 'ne'
              ? 'रकम प्राप्त गर्नुहोस् (Record Payment Received)'
              : 'Record Payment Received'
            : language === 'ne'
            ? 'नयाँ भुक्तानी दर्ता गर्नुहोस् (Pay Supplier)'
            : 'Record Payment to Supplier'}
        </span>
      </h4>
      <p className="text-[11px] text-emerald-800/80 mb-3">
        {language === 'ne'
          ? 'यसले नयाँ खर्च/आम्दानी कारोबार सिर्जना गरी नगद/बैंक र पार्टीको बाँकी रकम दुवै अद्यावधिक गर्छ।'
          : 'This records a new cash/bank transaction and reduces the party pending balance.'}
      </p>

      {submitError && (
        <div className="mb-4 p-3 bg-rose-100 border border-rose-200 text-rose-800 text-xs rounded-xl">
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
            min="1"
            step="any"
            placeholder={pendingBal > 0 ? String(pendingBal) : '5000'}
            value={settleAmount}
            onChange={(e) => setSettleAmount(e.target.value)}
            className="w-full px-3 py-2 bg-white border border-stone-300 rounded-xl text-sm font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-stone-700 mb-1">
            {t.dateBS}
          </label>
          <NepaliDatePicker value={settleDateBS} onChange={(val) => setSettleDateBS(val)} />
        </div>

        <div>
          <label className="block text-xs font-semibold text-stone-700 mb-1">
            {language === 'ne' ? 'जम्मा/भुक्तानी हुने खाता' : 'Cash / Bank Account'}
          </label>
          <select
            value={settleAccountId}
            onChange={(e) => {
              const id = e.target.value;
              setSettleAccountId(id);
              const acc = accounts.find((a) => a.id === id);
              if (acc?.type) setSettlePaymentMethod(acc.type);
            }}
            className="w-full px-3 py-2 bg-white border border-stone-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
          >
            {accounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                {acc.name} ({acc.type}) - Rs. {acc.currentBalance?.toLocaleString()}
              </option>
            ))}
          </select>
        </div>

        <div className="sm:col-span-3 bg-white p-3 rounded-xl border border-emerald-200/80">
          <SearchableCategorySelect
            type={isBuyer ? 'INCOME' : 'EXPENSE'}
            selectedCategoryName={settleCategory}
            selectedSubCategoryName={settleSubCategory}
            onCategoryChange={(val) => setSettleCategory(val)}
            onSubCategoryChange={(val) => setSettleSubCategory(val)}
            inlineDropdown={true}
          />
        </div>

        <div className="sm:col-span-2">
          <label className="block text-xs font-semibold text-stone-700 mb-1">
            {t.notes}
          </label>
          <input
            type="text"
            placeholder={
              isBuyer
                ? 'Cash received from buyer / Full settlement'
                : 'Payment for supplier invoices'
            }
            value={settleNotes}
            onChange={(e) => setSettleNotes(e.target.value)}
            className="w-full px-3 py-2 bg-white border border-stone-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
        </div>

        <div className="flex items-end">
          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full py-2 px-4 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl shadow-xs transition-colors flex items-center justify-center space-x-2 text-sm disabled:opacity-50"
          >
            {isSubmitting ? (
              <>
                <Loader2 size={16} className="animate-spin" />
                <span>{language === 'ne' ? 'प्रशोधन हुँदै...' : 'Processing...'}</span>
              </>
            ) : (
              <>
                <CheckCircle2 size={16} />
                <span>
                  {language === 'ne' ? 'भुक्तानी दर्ता गर्नुहोस्' : 'Confirm Settlement'}
                </span>
              </>
            )}
          </button>
        </div>
      </div>
    </form>
  );
}
