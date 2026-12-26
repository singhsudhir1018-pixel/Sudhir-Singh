import React from 'react';
import { X, Edit2, Save, Loader2 } from 'lucide-react';
import { BankAccount, Transaction } from '../../types';
import NepaliDatePicker from '../NepaliDatePicker';
import SearchableCategorySelect from '../SearchableCategorySelect';

export type KhataTxEffect =
  | 'ADD_DUE'
  | 'REDUCE_DUE'
  | 'NONE'
  | 'SUPPLIER_ADVANCE_ADD'
  | 'SUPPLIER_ADVANCE_SETTLE';

interface PartyKhataEditTxFormProps {
  editingTx: Transaction;
  isBuyer: boolean;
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
  editPartyEffect: KhataTxEffect;
  setEditPartyEffect: (val: KhataTxEffect) => void;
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
  isBuyer,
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
  editPartyEffect,
  setEditPartyEffect,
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
  const isCredit = editPaymentMethod === 'CREDIT';
  const isAdvancePay = editPaymentMethod === 'ADVANCE';
  const isNonCash = isCredit || isAdvancePay;
  const isExpenseTx = editingTx.type === 'EXPENSE';
  const isIncomeTx = editingTx.type === 'INCOME';

  const effectOptions: Array<{
    value: KhataTxEffect;
    label: string;
    desc: string;
    activeClass: string;
  }> = isCredit
    ? [
        {
          value: 'ADD_DUE',
          label: language === 'ne' ? 'उधारो थप (+)' : 'Add Due (+)',
          desc: isBuyer
            ? language === 'ne' ? 'लिन बाँकी रकम बढ्छ' : 'Increases receivable'
            : language === 'ne' ? 'दिन बाँकी रकम बढ्छ' : 'Increases payable',
          activeClass: 'bg-amber-500 text-stone-950 border-amber-500',
        },
      ]
    : isAdvancePay
    ? [
        {
          value: 'SUPPLIER_ADVANCE_SETTLE',
          label: language === 'ne' ? 'पेश्कीबाट खरिद (-)' : 'Deduct from Advance (-)',
          desc:
            language === 'ne'
              ? 'नगद/बैंक घट्दैन — आपूर्तिकर्तासँगको पेश्की रकमबाट घट्छ'
              : 'No cash/bank impact — deducts from Supplier advance/credit',
          activeClass: 'bg-indigo-600 text-white border-indigo-600',
        },
      ]
    : [
        {
          value: 'REDUCE_DUE',
          label: isBuyer
            ? language === 'ne' ? 'बाँकी घट्यो (-)' : 'Reduces Due (-)'
            : language === 'ne' ? 'भुक्तानी / रकम तिरेको' : 'Payment Made',
          desc: isBuyer
            ? language === 'ne' ? 'लिन बाँकी हिसाब घट्छ' : 'Reduces receivable'
            : language === 'ne' ? 'दिन बाँकी घट्छ, बढी भए पेश्की/फिर्ता लिन बाँकी बन्छ' : 'Clears due; excess becomes advance/refund due',
          activeClass: isBuyer
            ? 'bg-emerald-600 text-white border-emerald-600'
            : 'bg-rose-600 text-white border-rose-600',
        },
        {
          value: 'NONE',
          label: language === 'ne' ? 'सीधा नगद' : 'Direct Cash',
          desc:
            language === 'ne'
              ? 'खाताको बाँकी रकममा असर पार्दैन'
              : 'Does not change Khata due',
          activeClass: 'bg-stone-700 text-white border-stone-700',
        },
        ...(!isBuyer && isExpenseTx
          ? [
              {
                value: 'SUPPLIER_ADVANCE_ADD' as KhataTxEffect,
                label: language === 'ne' ? 'पेश्की / अग्रिम (+)' : 'Advance Given (+)',
                desc:
                  language === 'ne'
                    ? 'फिर्ता लिन बाँकी / पेश्की बढ्छ'
                    : 'Adds to Advance / Refund Due',
                activeClass: 'bg-sky-600 text-white border-sky-600',
              },
            ]
          : []),
        ...(!isBuyer && isIncomeTx
          ? [
              {
                value: 'SUPPLIER_ADVANCE_SETTLE' as KhataTxEffect,
                label: language === 'ne' ? 'फिर्ता प्राप्त (-)' : 'Refund Received (-)',
                desc:
                  language === 'ne'
                    ? 'नगद फिर्ता आएपछि पेश्की/फिर्ता लिन बाँकी घट्छ'
                    : 'Reduces Advance / Refund Due',
                activeClass: 'bg-emerald-600 text-white border-emerald-600',
              },
            ]
          : []),
      ];

  const handleMethodChange = (nextMethod: string) => {
    setEditPaymentMethod(nextMethod);
    if (nextMethod === 'CREDIT') {
      setEditPartyEffect('ADD_DUE');
    } else if (nextMethod === 'ADVANCE') {
      setEditPartyEffect('SUPPLIER_ADVANCE_SETTLE');
    } else if (editPartyEffect === 'ADD_DUE' || (editPartyEffect === 'SUPPLIER_ADVANCE_SETTLE' && isExpenseTx)) {
      setEditPartyEffect('REDUCE_DUE');
    }
  };

  return (
    <form
      onSubmit={onSubmit}
      className="p-4 sm:p-5 bg-blue-50/75 border-b border-blue-200 animate-in slide-in-from-top-3 duration-200 space-y-3.5"
    >
      <div className="flex items-center justify-between gap-2">
        <h4 className="font-bold text-blue-950 text-sm flex items-center space-x-2">
          <Edit2 size={15} className="text-blue-700 shrink-0" />
          <span>
            {language === 'ne' ? 'कारोबार विवरण सम्पादन गर्नुहोस्' : 'Edit Transaction Entry'}
          </span>
        </h4>
        <button
          type="button"
          onClick={onCancel}
          className="text-stone-500 hover:text-stone-800 p-2 -mr-1 rounded-xl hover:bg-blue-100/70"
        >
          <X size={18} />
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
            className="w-full px-3 py-2.5 sm:py-2 bg-white border border-stone-300 rounded-xl text-base sm:text-sm font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-500"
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
            onChange={(e) => handleMethodChange(e.target.value)}
            className="w-full px-3 py-2.5 sm:py-2 bg-white border border-stone-300 rounded-xl text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium"
          >
            <option value="CASH">{t.cash}</option>
            <option value="BANK">{t.bankTransfer}</option>
            <option value="WALLET">{t.digitalWallet}</option>
            <option value="CREDIT">{t.creditUdharo}</option>
            {!isBuyer && isExpenseTx && (
              <option value="ADVANCE">
                {language === 'ne' ? 'पेश्कीबाट समायोजन (नगद नघट्ने)' : 'From Advance (Non-cash)'}
              </option>
            )}
          </select>
        </div>
      </div>

      {/* Clear Khata Effect Selector */}
      <div className="bg-white/90 p-3 rounded-xl border border-blue-200 space-y-2">
        <div className="text-xs font-bold text-stone-800">
          {language === 'ne'
            ? 'यो कारोबारले पार्टी खातामा कस्तो असर पार्छ?'
            : 'How should this entry affect the Khata balance?'}
        </div>
        <div className={`grid gap-2 ${effectOptions.length >= 3 ? 'grid-cols-1 sm:grid-cols-3' : effectOptions.length === 2 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'}`}>
          {effectOptions.map((opt) => {
            const selected = editPartyEffect === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => setEditPartyEffect(opt.value)}
                className={`text-left px-3 py-2.5 rounded-xl border transition-colors ${
                  selected
                    ? `${opt.activeClass} shadow-xs`
                    : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                }`}
              >
                <div className="text-xs font-bold leading-snug">{opt.label}</div>
                <div className={`text-[11px] leading-snug mt-0.5 ${selected ? 'opacity-90' : 'text-stone-500'}`}>
                  {opt.desc}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {!isNonCash && (
        <div>
          <label className="block text-xs font-semibold text-stone-700 mb-1">
            {language === 'ne' ? 'जम्मा/भुक्तानी हुने खाता' : 'Cash / Bank Account'}
          </label>
          <select
            value={editAccountId}
            onChange={(e) => setEditAccountId(e.target.value)}
            className="w-full px-3 py-2.5 sm:py-2 bg-white border border-stone-300 rounded-xl text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium"
          >
            <option value="">
              {language === 'ne' ? '-- खाता छान्नुहोस् --' : '-- Select Account --'}
            </option>
            {accounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                {acc.name} ({acc.type}) - Rs. {(Number(acc.currentBalance) || 0).toLocaleString()}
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
            className="w-full px-3 py-2.5 sm:py-2 bg-white border border-stone-300 rounded-xl text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <div className="grid grid-cols-2 sm:flex gap-2 shrink-0">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2.5 sm:py-2 bg-white border border-stone-300 text-stone-700 font-semibold rounded-xl text-sm hover:bg-stone-50"
          >
            {t.cancel}
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="px-4 py-2.5 sm:py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-sm flex items-center justify-center space-x-1.5 disabled:opacity-50"
          >
            {isSubmitting ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
            <span>{t.saveEntry}</span>
          </button>
        </div>
      </div>
    </form>
  );
}
