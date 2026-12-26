import React, { useState } from 'react';
import { CheckCircle2, Loader2, ChevronDown, ChevronUp } from 'lucide-react';
import { BankAccount } from '../../types';
import NepaliDatePicker from '../NepaliDatePicker';
import SearchableCategorySelect from '../SearchableCategorySelect';

export type PartySettleMode = 'STANDARD' | 'GIVE_ADVANCE' | 'RECEIVE_REFUND' | 'USE_ADVANCE' | 'ADD_BILL';

interface PartyKhataSettlementFormProps {
  isBuyer: boolean;
  settleMode?: PartySettleMode;
  pendingBal: number;
  advanceBal?: number;
  settleAmount: string;
  setSettleAmount: (val: string) => void;
  settleDateBS: string;
  setSettleDateBS: (val: string) => void;
  settleAccountId: string;
  setSettleAccountId: (val: string) => void;
  settlePaymentMethod: string;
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
  settleMode = 'STANDARD',
  pendingBal,
  advanceBal = 0,
  settleAmount,
  setSettleAmount,
  settleDateBS,
  setSettleDateBS,
  settleAccountId,
  setSettleAccountId,
  settlePaymentMethod,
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
  const [showCategory, setShowCategory] = useState(false);
  const activeAccounts = accounts.filter((a) => a.status !== 'INACTIVE');
  const effectiveMethod =
    settlePaymentMethod === 'BANK' || settlePaymentMethod === 'WALLET'
      ? settlePaymentMethod
      : 'CASH';
  const matchingAccounts = activeAccounts.filter((a) => a.type === effectiveMethod);

  const isGiveAdvance = !isBuyer && settleMode === 'GIVE_ADVANCE';
  const isReceiveRefund = !isBuyer && settleMode === 'RECEIVE_REFUND';
  const isUseAdvance = !isBuyer && settleMode === 'USE_ADVANCE';
  const isAddBill = !isBuyer && settleMode === 'ADD_BILL';
  const isNonCashMode = isUseAdvance || isAddBill;
  const quickFillAmt = isReceiveRefund ? advanceBal : isGiveAdvance || isUseAdvance || isAddBill ? 0 : pendingBal;

  const wrapperTheme = isGiveAdvance
    ? 'bg-sky-50/60 border-sky-200'
    : isUseAdvance
    ? 'bg-indigo-50/60 border-indigo-200'
    : isAddBill
    ? 'bg-amber-50/60 border-amber-200'
    : isReceiveRefund
    ? 'bg-emerald-50/60 border-emerald-200'
    : isBuyer
    ? 'bg-emerald-50/50 border-emerald-200'
    : 'bg-rose-50/40 border-rose-200';

  const activeBtnTheme = isGiveAdvance
    ? 'bg-sky-600 text-white border-sky-600'
    : isReceiveRefund || isBuyer
    ? 'bg-emerald-600 text-white border-emerald-600'
    : 'bg-rose-600 text-white border-rose-600';

  const submitBtnTheme = isGiveAdvance
    ? 'bg-sky-600 hover:bg-sky-700'
    : isUseAdvance
    ? 'bg-indigo-600 hover:bg-indigo-700'
    : isAddBill
    ? 'bg-amber-600 hover:bg-amber-700'
    : isReceiveRefund || isBuyer
    ? 'bg-emerald-600 hover:bg-emerald-700'
    : 'bg-rose-600 hover:bg-rose-700';

  const formHint = isGiveAdvance
    ? language === 'ne'
      ? 'आपूर्तिकर्तालाई पेश्की / अग्रिम रकम दिनुहोस् — नगद/बैंकबाट घट्नेछ र "फिर्ता लिन बाँकी / पेश्की" मा जोडिनेछ।'
      : 'Give advance to supplier — deducts from cash/bank and adds to Refund Due / Advance.'
    : isUseAdvance
    ? language === 'ne'
      ? 'आपूर्तिकर्तासँगको पेश्की/बाँकी रकमबाट सामान (दाना/चल्ला) लिएको दर्ता — नगद/बैंक घट्दैन, सिधै पेश्कीबाट घट्नेछ र बाँकी रहे मात्र फिर्ता लिन बाँकीमा देखिनेछ।'
      : 'Record goods received against Supplier advance — no cash/bank deducted; reduces advance balance cleanly.'
    : isAddBill
    ? language === 'ne'
      ? 'आपूर्तिकर्ताबाट उधारोमा सामान (जस्तै: चल्ला/दाना) खरिद दर्ता — नगद/बैंक घट्दैन, "दिन बाँकी" मा जोडिनेछ।'
      : 'Record credit purchase from supplier — no cash/bank deducted; adds to Payable due.'
    : isReceiveRefund
    ? language === 'ne'
      ? 'आपूर्तिकर्ताबाट नगद/बैंकमा फिर्ता पाएको रकम दर्ता — खातामा जम्मा हुन्छ र पेश्की/फिर्ता लिन बाँकी घट्छ।'
      : 'Record cash refund received from supplier — adds to cash/bank and reduces Refund Due.'
    : !isBuyer
    ? language === 'ne'
      ? 'आपूर्तिकर्तालाई तिरेको रकम दर्ता — पहिले दिन बाँकी घट्छ, बढी तिरेको रकम स्वतः "फिर्ता लिन बाँकी / पेश्की" मा जम्मा हुन्छ।'
      : 'Record payment to supplier — clears due first; any overpayment automatically becomes Advance / Refund Due.'
    : null;

  return (
    <form
      onSubmit={onSubmit}
      className={`p-4 sm:p-5 border-b space-y-3 animate-in slide-in-from-top-2 duration-200 ${wrapperTheme}`}
    >
      {formHint && (
        <div className="text-[11px] font-medium text-stone-700 bg-white/85 border border-stone-200 rounded-xl px-3 py-2 leading-relaxed">
          {formHint}
        </div>
      )}

      {submitError && (
        <div className="p-2.5 bg-rose-100 border border-rose-200 text-rose-800 text-xs rounded-xl">
          {submitError}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-xs font-semibold text-stone-700">
              {t.amount} (Rs.) *
            </label>
            {quickFillAmt > 0 && (
              <button
                type="button"
                onClick={() => setSettleAmount(String(quickFillAmt))}
                className="text-[11px] font-semibold text-emerald-700 hover:underline"
              >
                {language === 'ne' ? `पूरा: Rs. ${quickFillAmt.toLocaleString()}` : `Full: ${quickFillAmt.toLocaleString()}`}
              </button>
            )}
          </div>
          <input
            type="number"
            required
            min="1"
            step="any"
            placeholder={quickFillAmt > 0 ? String(quickFillAmt) : '0'}
            value={settleAmount}
            onChange={(e) => setSettleAmount(e.target.value)}
            className="w-full px-3 py-2.5 sm:py-2 bg-white border border-stone-300 rounded-xl text-base sm:text-sm font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-stone-700 mb-1">
            {t.dateBS}
          </label>
          <NepaliDatePicker value={settleDateBS} onChange={(val) => setSettleDateBS(val)} />
        </div>
      </div>

      {!isNonCashMode && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1">
              {language === 'ne' ? 'भुक्तानी माध्यम' : 'Method'}
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {(['CASH', 'BANK', 'WALLET'] as const).map((pm) => (
                <button
                  type="button"
                  key={pm}
                  onClick={() => {
                    setSettlePaymentMethod(pm);
                    const nextAcc = activeAccounts.find((a) => a.type === pm);
                    setSettleAccountId(nextAcc?.id || '');
                  }}
                  className={`py-2.5 sm:py-2 px-1 rounded-xl text-xs font-bold border transition-colors ${
                    effectiveMethod === pm
                      ? activeBtnTheme
                      : 'bg-white text-stone-600 border-stone-300 hover:bg-stone-50'
                  }`}
                >
                  {pm === 'CASH' ? (t.cash || 'Cash') : pm === 'BANK' ? (t.bank || 'Bank') : (t.wallet || 'Wallet')}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1">
              {language === 'ne' ? 'खाता छान्नुहोस्' : 'Account'}
            </label>
            {matchingAccounts.length > 0 ? (
              <select
                value={
                  matchingAccounts.some((a) => a.id === settleAccountId)
                    ? settleAccountId
                    : matchingAccounts[0].id
                }
                onChange={(e) => {
                  const id = e.target.value;
                  setSettleAccountId(id);
                  const acc = activeAccounts.find((a) => a.id === id);
                  if (acc?.type) setSettlePaymentMethod(acc.type);
                }}
                className="w-full px-3 py-2.5 sm:py-2 bg-white border border-stone-300 rounded-xl text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 font-medium"
              >
                {matchingAccounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name} — Rs. {(Number(acc.currentBalance) || 0).toLocaleString()}
                  </option>
                ))}
              </select>
            ) : (
              <div className="px-3 py-2 bg-amber-50 border border-amber-200 rounded-xl text-[11px] text-amber-800">
                {language === 'ne'
                  ? `${effectiveMethod} खाता स्वतः बन्नेछ।`
                  : `Auto-creates ${effectiveMethod} account on save.`}
              </div>
            )}
          </div>
        </div>
      )}

      <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-end">
        <div className="flex-1">
          <label className="block text-xs font-semibold text-stone-700 mb-1">
            {language === 'ne' ? 'विवरण / कैफियत' : 'Description / Notes'}
          </label>
          <input
            type="text"
            placeholder={
              isUseAdvance
                ? language === 'ne' ? 'जस्तै: दाना खरिद (पेश्कीबाट)' : 'e.g., Feed received against advance'
                : isAddBill
                ? language === 'ne' ? 'जस्तै: चल्ला खरिद (उधारोमा)' : 'e.g., Chicks purchased on credit'
                : isGiveAdvance
                ? language === 'ne' ? 'जस्तै: दाना / चल्ला को लागि पेश्की' : 'e.g., Advance for feed / chicks'
                : isReceiveRefund
                ? language === 'ne' ? 'जस्तै: बढी भुक्तानी फिर्ता प्राप्त' : 'e.g., Refund received from supplier'
                : isBuyer
                ? language === 'ne' ? 'जस्तै: बाँकी रकम प्राप्त' : 'e.g., Balance payment received'
                : language === 'ne' ? 'जस्तै: एकिकृत कृषि फर्मलाई भुक्तानी' : 'e.g., Payment to supplier'
            }
            value={settleNotes}
            onChange={(e) => setSettleNotes(e.target.value)}
            className="w-full px-3 py-2.5 sm:py-2 bg-white border border-stone-300 rounded-xl text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
          />
        </div>

        <button
          type="submit"
          disabled={isSubmitting}
          className={`py-2.5 sm:py-2 px-5 text-white font-bold rounded-xl shadow-xs transition-colors flex items-center justify-center gap-1.5 text-sm disabled:opacity-50 shrink-0 ${submitBtnTheme}`}
        >
          {isSubmitting ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
          <span>
            {isSubmitting
              ? language === 'ne' ? 'सेभ हुँदै...' : 'Saving...'
              : isUseAdvance
              ? language === 'ne' ? 'पेश्कीबाट खरिद सेभ' : 'Save Purchase'
              : isAddBill
              ? language === 'ne' ? 'उधारो बिल सेभ' : 'Save Credit Bill'
              : isGiveAdvance
              ? language === 'ne' ? 'पेश्की सेभ गर्नुहोस्' : 'Save Advance'
              : isReceiveRefund
              ? language === 'ne' ? 'फिर्ता प्राप्त सेभ' : 'Save Refund'
              : language === 'ne' ? 'सेभ गर्नुहोस्' : 'Save'}
          </span>
        </button>
      </div>

      <div>
        <button
          type="button"
          onClick={() => setShowCategory((v) => !v)}
          className="inline-flex items-center gap-1 text-[11px] font-semibold text-stone-500 hover:text-stone-800"
        >
          {showCategory ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          <span>
            {language === 'ne'
              ? settleCategory ? `वर्ग: ${settleCategory}` : 'वर्ग छान्नुहोस् (ऐच्छिक)'
              : settleCategory ? `Category: ${settleCategory}` : 'Category (Optional)'}
          </span>
        </button>
        {showCategory && (
          <div className="mt-2 bg-white p-3 rounded-xl border border-stone-200">
            <SearchableCategorySelect
              type={isBuyer || isReceiveRefund ? 'INCOME' : 'EXPENSE'}
              selectedCategoryName={settleCategory}
              selectedSubCategoryName={settleSubCategory}
              onCategoryChange={(val) => setSettleCategory(val)}
              onSubCategoryChange={(val) => setSettleSubCategory(val)}
              inlineDropdown={true}
            />
          </div>
        )}
      </div>
    </form>
  );
}
