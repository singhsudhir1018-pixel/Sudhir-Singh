import React, { useState, useEffect } from 'react';
import {
  UploadCloud,
  Save,
  X,
  Paperclip,
  Camera as CameraIcon,
  FileText,
  Eye,
  Landmark,
  Check,
  Loader2,
} from 'lucide-react';
import { BankAccount, Batch, Partner, Party } from '../../types';
import SearchableCategorySelect from '../SearchableCategorySelect';
import NepaliDatePicker from '../NepaliDatePicker';

export interface TransactionFormState {
  type: 'INCOME' | 'EXPENSE' | 'CAPITAL_INFLOW';
  amount: string;
  category: string;
  subCategory: string;
  partyId: string;
  batchId: string;
  accountId: string;
  dateBS: string;
  paymentMethod: string;
  notes: string;
  addToInventory: boolean;
  inventoryItemName: string;
  quantity: string;
  unit: string;
  unitPrice: string;
}

interface TransactionFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  parsing: boolean;
  ocrNotice: string | null;
  onClearOcrNotice: () => void;
  editingId: string | null;
  formData: TransactionFormState;
  setFormData: React.Dispatch<React.SetStateAction<TransactionFormState>>;
  isSavingTx: boolean;
  onSubmit: (e: React.FormEvent) => void;
  parties: Party[];
  partners: Partner[];
  batches: Batch[];
  accounts: BankAccount[];
  onQuickAddAccount?: (data: {
    name: string;
    type: 'CASH' | 'BANK' | 'WALLET';
    bankName?: string;
    accountNumber?: string;
  }) => Promise<{ id: string; name: string; type: 'CASH' | 'BANK' | 'WALLET' } | null>;
  applyPartyBalance: boolean;
  setApplyPartyBalance: (val: boolean) => void;
  editingOldWasCredit: boolean;
  billInputRef: React.RefObject<HTMLInputElement | null>;
  onBillFileChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onCameraBillCapture: () => void;
  pendingReceiptFile: File | null;
  pendingReceiptPreview: string | null;
  existingReceiptUrl: string | null;
  existingReceiptName: string | null;
  existingReceiptType: string | null;
  receiptRemoved: boolean;
  onPreviewPendingBill: (bill: { url: string; name?: string; type?: string }) => void;
  onRemoveBill: () => void;
  language: 'en' | 'ne';
  t: any;
}

export default function TransactionFormModal({
  isOpen,
  onClose,
  parsing,
  ocrNotice,
  onClearOcrNotice,
  editingId,
  formData,
  setFormData,
  isSavingTx,
  onSubmit,
  parties,
  partners,
  batches,
  accounts,
  onQuickAddAccount,
  applyPartyBalance,
  setApplyPartyBalance,
  editingOldWasCredit,
  billInputRef,
  onBillFileChange,
  onCameraBillCapture,
  pendingReceiptFile,
  pendingReceiptPreview,
  existingReceiptUrl,
  existingReceiptName,
  existingReceiptType,
  receiptRemoved,
  onPreviewPendingBill,
  onRemoveBill,
  language,
  t,
}: TransactionFormModalProps) {
  const [isAddingAccount, setIsAddingAccount] = useState(false);
  const [newAccName, setNewAccName] = useState('');
  const [newAccBankName, setNewAccBankName] = useState('');
  const [newAccNumber, setNewAccNumber] = useState('');
  const [isCreatingAccount, setIsCreatingAccount] = useState(false);
  const [accountAddError, setAccountAddError] = useState<string | null>(null);

  useEffect(() => {
    setIsAddingAccount(false);
    setNewAccName('');
    setNewAccBankName('');
    setNewAccNumber('');
    setAccountAddError(null);
  }, [isOpen, editingId]);

  if (!isOpen) return null;

  const activeAccounts = accounts.filter((a) => a.status !== 'INACTIVE');
  const matchingAccounts =
    formData.paymentMethod === 'CREDIT'
      ? []
      : activeAccounts.filter((a) => a.type === formData.paymentMethod);

  const handleCreateAccount = async () => {
    if (!onQuickAddAccount) return;
    if (formData.paymentMethod === 'CREDIT') return;
    if (!newAccName.trim()) {
      setAccountAddError(language === 'ne' ? 'कृपया खाताको नाम लेख्नुहोस्।' : 'Please enter account name.');
      return;
    }
    setIsCreatingAccount(true);
    setAccountAddError(null);
    try {
      const targetType = formData.paymentMethod as 'CASH' | 'BANK' | 'WALLET';
      const created = await onQuickAddAccount({
        name: newAccName.trim(),
        type: targetType,
        bankName: newAccBankName.trim(),
        accountNumber: newAccNumber.trim(),
      });
      if (created) {
        setFormData((prev) => ({
          ...prev,
          paymentMethod: created.type,
          accountId: created.id,
        }));
        setIsAddingAccount(false);
        setNewAccName('');
        setNewAccBankName('');
        setNewAccNumber('');
      }
    } catch (err: any) {
      setAccountAddError(err?.message || (language === 'ne' ? 'खाता थप्न सकिएन।' : 'Failed to add account.'));
    } finally {
      setIsCreatingAccount(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-stone-900/50 flex items-center justify-center p-3 sm:p-4 z-50">
      <div className="bg-white rounded-2xl w-full max-w-2xl max-h-[92dvh] flex flex-col shadow-xl overflow-hidden">
        <div className="flex justify-between items-center p-4 sm:p-6 border-b border-stone-100 shrink-0">
          <h2 className="text-lg sm:text-xl font-bold text-stone-800">
            {parsing ? t.parsingReceipt : editingId ? t.edit : t.addTransaction}
          </h2>
          <button
            onClick={onClose}
            className="text-stone-400 hover:text-stone-600 p-1"
          >
            <X size={20} />
          </button>
        </div>

        {parsing ? (
          <div className="p-12 text-center">
            <div className="w-12 h-12 border-4 border-emerald-200 border-t-emerald-600 rounded-full animate-spin mx-auto mb-4"></div>
            <p className="text-stone-600">{t.aiExtracting}</p>
          </div>
        ) : (
          <div className="overflow-y-auto flex-1">
            {ocrNotice && (
              <div className="mx-4 sm:mx-6 mt-4 p-3 bg-amber-50 border border-amber-200 rounded-xl text-amber-800 text-xs flex justify-between items-center">
                <span>{ocrNotice}</span>
                <button
                  type="button"
                  onClick={onClearOcrNotice}
                  className="text-amber-500 hover:text-amber-700 ml-2 font-bold text-sm"
                >
                  ✕
                </button>
              </div>
            )}
            <form onSubmit={onSubmit} className="p-4 sm:p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-stone-700 mb-1">
                    {t.type}
                  </label>
                  <select
                    value={formData.type}
                    disabled={formData.type === 'CAPITAL_INFLOW'}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        type: e.target.value as 'INCOME' | 'EXPENSE',
                        category: '',
                        subCategory: '',
                      })
                    }
                    className="w-full px-4 py-2 bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:opacity-70"
                  >
                    <option value="EXPENSE">{t.expense}</option>
                    <option value="INCOME">{t.income}</option>
                    {formData.type === 'CAPITAL_INFLOW' && (
                      <option value="CAPITAL_INFLOW">
                        {t.partnerCapital || 'Capital Inflow'}
                      </option>
                    )}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-stone-700 mb-1">
                    {t.dateBS}
                  </label>
                  <NepaliDatePicker
                    value={formData.dateBS}
                    onChange={(val) => setFormData({ ...formData, dateBS: val })}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-stone-700 mb-1">
                    {t.amount}
                  </label>
                  <input
                    type="number"
                    value={formData.amount}
                    onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
                    required
                    min="0"
                    className="w-full px-4 py-2 bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div className="w-full">
                  <SearchableCategorySelect
                    type={formData.type}
                    selectedCategoryName={formData.category}
                    selectedSubCategoryName={formData.subCategory}
                    onCategoryChange={(val) => {
                      const isInv = [
                        'feed',
                        'medicine',
                        'seed',
                        'fertilizer',
                        'दाना',
                        'औषधि',
                        'बिउ',
                        'मल',
                        'विषादी',
                      ].some((k) => val.toLowerCase().includes(k));
                      setFormData((prev) => ({
                        ...prev,
                        category: val,
                        ...(isInv && prev.type === 'EXPENSE' && !editingId
                          ? { addToInventory: true, inventoryItemName: val }
                          : {}),
                      }));
                    }}
                    onSubCategoryChange={(val) => {
                      const isInv = [
                        'feed',
                        'medicine',
                        'seed',
                        'fertilizer',
                        'दाना',
                        'औषधि',
                        'बिउ',
                        'मल',
                        'विषादी',
                      ].some((k) => val.toLowerCase().includes(k));
                      setFormData((prev) => ({
                        ...prev,
                        subCategory: val,
                        ...(isInv && prev.type === 'EXPENSE' && !editingId
                          ? { addToInventory: true, inventoryItemName: val }
                          : {}),
                      }));
                    }}
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-stone-700 mb-1">
                    {t.partyOrPartner || 'Party / Partner'} (Optional)
                  </label>
                  <select
                    value={formData.partyId}
                    onChange={(e) => {
                      const pid = e.target.value;
                      const p = parties.find((item) => item.id === pid);
                      setFormData((prev) => ({
                        ...prev,
                        partyId: pid,
                        ...(!editingId && !prev.category && p?.balanceCategory
                          ? {
                              type: p.type === 'BUYER' ? 'INCOME' : 'EXPENSE',
                              category: p.balanceCategory,
                              subCategory: p.balanceSubCategory || '',
                            }
                          : {}),
                        notes:
                          !editingId && !prev.notes.trim() && p?.balanceReason
                            ? p.balanceReason
                            : prev.notes,
                      }));
                      if (!editingId) {
                        setApplyPartyBalance(Boolean(p && (Number(p.pendingBalance) || 0) > 0));
                      }
                    }}
                    className="w-full px-4 py-2 bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    <option value="">
                      {language === 'ne' ? '-- छान्नुहोस् --' : '-- Select Party or Partner --'}
                    </option>
                    {partners.length > 0 && (
                      <optgroup label={language === 'ne' ? 'साझेदारहरू (Partners)' : 'Partners'}>
                        {partners.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({language === 'ne' ? 'साझेदार' : 'Partner'})
                          </option>
                        ))}
                      </optgroup>
                    )}
                    {parties.length > 0 && (
                      <optgroup
                        label={
                          language === 'ne'
                            ? 'पार्टीहरू (Parties)'
                            : 'Parties (Buyers & Suppliers)'
                        }
                      >
                        {parties.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.partyCode ? `[${p.partyCode}] ` : ''}{p.name} (
                            {p.type === 'BUYER'
                              ? language === 'ne'
                                ? 'क्रेता'
                                : 'Buyer'
                              : language === 'ne'
                              ? 'आपूर्तिकर्ता'
                              : 'Supplier'}
                            )
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-stone-700 mb-1">
                    {t.paymentMethod}
                  </label>
                  <select
                    value={formData.paymentMethod}
                    onChange={(e) => {
                      const pm = e.target.value;
                      const nextAcc =
                        pm !== 'CREDIT'
                          ? activeAccounts.find((a) => a.type === pm)?.id || ''
                          : '';
                      setFormData({ ...formData, paymentMethod: pm, accountId: nextAcc });
                      setIsAddingAccount(false);
                      if (editingId && editingOldWasCredit && pm !== 'CREDIT') {
                        setApplyPartyBalance(false);
                      } else if (!editingId && pm !== 'CREDIT') {
                        const p = parties.find((item) => item.id === formData.partyId);
                        setApplyPartyBalance(Boolean(p && (Number(p.pendingBalance) || 0) > 0));
                      }
                    }}
                    className="w-full px-4 py-2 bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    <option value="CASH">{t.cash}</option>
                    <option value="BANK">{t.bankTransfer}</option>
                    <option value="WALLET">{t.digitalWallet}</option>
                    <option value="CREDIT">{t.creditUdharo}</option>
                  </select>
                </div>
              </div>

              {formData.paymentMethod !== 'CREDIT' && (
                <div className="p-3 bg-stone-50 border border-stone-200 rounded-xl space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-semibold text-stone-700">
                      {formData.type === 'INCOME' || formData.type === 'CAPITAL_INFLOW'
                        ? language === 'ne'
                          ? 'रकम जम्मा हुने खाता छान्नुहोस् (Deposit Account)'
                          : 'Deposit Into Account'
                        : language === 'ne'
                        ? 'भुक्तानी हुने खाता छान्नुहोस् (Payment Account)'
                        : 'Pay From Account'}
                    </label>
                    {onQuickAddAccount && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsAddingAccount((v) => !v);
                          setAccountAddError(null);
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 hover:text-emerald-800 shrink-0"
                      >
                        <Landmark size={12} />
                        <span>
                          {isAddingAccount
                            ? language === 'ne'
                              ? 'बन्द गर्नुहोस्'
                              : 'Close'
                            : language === 'ne'
                            ? '+ नयाँ खाता थप्नुहोस्'
                            : '+ Add Account'}
                        </span>
                      </button>
                    )}
                  </div>

                  {matchingAccounts.length > 0 ? (
                    <select
                      value={formData.accountId || matchingAccounts[0].id}
                      onChange={(e) => setFormData({ ...formData, accountId: e.target.value })}
                      className="w-full px-3.5 py-2 bg-white border border-stone-300 rounded-xl text-sm font-medium text-stone-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    >
                      {matchingAccounts.map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.name}
                          {acc.bankName ? ` (${acc.bankName})` : ''} — Rs.{' '}
                          {(Number(acc.currentBalance) || 0).toLocaleString()}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <div className="px-3 py-2 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-800">
                      {language === 'ne'
                        ? `कुनै ${formData.paymentMethod} खाता छैन — सेभ गर्दा स्वतः डिफल्ट खाता बन्नेछ वा "+ नयाँ खाता थप्नुहोस्" थिच्नुहोस्।`
                        : `No ${formData.paymentMethod} account found — a default one will be created on save, or click "+ Add Account".`}
                    </div>
                  )}

                  {isAddingAccount && onQuickAddAccount && (
                    <div className="p-3 bg-emerald-50/80 border border-emerald-200 rounded-xl space-y-2">
                      <div className="text-xs font-bold text-emerald-900">
                        {language === 'ne'
                          ? `नयाँ ${formData.paymentMethod} खाता थप्नुहोस्`
                          : `Quick Add ${formData.paymentMethod} Account`}
                      </div>
                      {accountAddError && (
                        <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 px-2.5 py-1.5 rounded-lg">
                          {accountAddError}
                        </div>
                      )}
                      <input
                        type="text"
                        value={newAccName}
                        onChange={(e) => setNewAccName(e.target.value)}
                        placeholder={
                          formData.paymentMethod === 'CASH'
                            ? language === 'ne'
                              ? 'खाताको नाम (जस्तै: मुख्य नगद बाकस) *'
                              : 'Account Name (e.g. Main Cash Box) *'
                            : formData.paymentMethod === 'BANK'
                            ? language === 'ne'
                              ? 'बैंक खाताको नाम (जस्तै: Nabil Bank) *'
                              : 'Account Name (e.g. Nabil Bank) *'
                            : language === 'ne'
                            ? 'वालेटको नाम (जस्तै: eSewa / Khalti) *'
                            : 'Wallet Name (e.g. eSewa / Khalti) *'
                        }
                        className="w-full px-3 py-1.5 bg-white border border-emerald-200 rounded-lg text-xs font-medium"
                      />
                      {formData.paymentMethod !== 'CASH' && (
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            type="text"
                            value={newAccBankName}
                            onChange={(e) => setNewAccBankName(e.target.value)}
                            placeholder={language === 'ne' ? 'बैंक / सेवा नाम (ऐच्छिक)' : 'Bank / Provider'}
                            className="w-full px-3 py-1.5 bg-white border border-emerald-200 rounded-lg text-xs"
                          />
                          <input
                            type="text"
                            value={newAccNumber}
                            onChange={(e) => setNewAccNumber(e.target.value)}
                            placeholder={language === 'ne' ? 'खाता / आईडी नं.' : 'A/C or Wallet ID'}
                            className="w-full px-3 py-1.5 bg-white border border-emerald-200 rounded-lg text-xs"
                          />
                        </div>
                      )}
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setIsAddingAccount(false)}
                          className="px-2.5 py-1 bg-white border border-stone-200 text-stone-600 rounded-lg text-xs font-semibold"
                        >
                          {t.cancel || 'Cancel'}
                        </button>
                        <button
                          type="button"
                          disabled={isCreatingAccount}
                          onClick={handleCreateAccount}
                          className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold inline-flex items-center gap-1 disabled:opacity-50"
                        >
                          {isCreatingAccount ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />}
                          <span>{language === 'ne' ? 'खाता सेभ' : 'Add Account'}</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {(() => {
                const selectedParty = parties.find((p) => p.id === formData.partyId);
                if (!selectedParty || formData.paymentMethod === 'CREDIT') return null;
                const pBal = Number(selectedParty.pendingBalance) || 0;
                return (
                  <div className="p-3 bg-emerald-50/70 border border-emerald-200 rounded-xl text-xs space-y-1.5">
                    <div className="flex items-center justify-between text-emerald-950 font-semibold">
                      <span>
                        {selectedParty.name} (
                        {selectedParty.type === 'SUPPLIER'
                          ? language === 'ne'
                            ? 'आपूर्तिकर्ता'
                            : 'Supplier'
                          : language === 'ne'
                          ? 'क्रेता'
                          : 'Buyer'}
                        )
                      </span>
                      <span className={pBal > 0 ? 'text-rose-700 font-bold' : 'text-emerald-700'}>
                        {pBal > 0
                          ? `${
                              selectedParty.type === 'SUPPLIER'
                                ? language === 'ne'
                                  ? 'दिन बाँकी'
                                  : 'To Pay'
                                : language === 'ne'
                                ? 'लिन बाँकी'
                                : 'To Get'
                            }: Rs. ${pBal.toLocaleString()}`
                          : language === 'ne'
                          ? 'हाल बाँकी: Rs. 0'
                          : 'Current Due: Rs. 0'}
                      </span>
                    </div>
                    {(selectedParty.balanceCategory ||
                      selectedParty.balanceSubCategory ||
                      selectedParty.balanceReason) && (
                      <div className="text-[11px] text-amber-900 bg-amber-50/80 border border-amber-200/80 rounded-lg px-2.5 py-1 space-y-0.5">
                        {(selectedParty.balanceCategory || selectedParty.balanceSubCategory) && (
                          <div>
                            <span className="font-semibold">
                              {language === 'ne' ? 'वर्ग: ' : 'Category: '}
                            </span>
                            <span>
                              {selectedParty.balanceSubCategory
                                ? `${selectedParty.balanceCategory} › ${selectedParty.balanceSubCategory}`
                                : selectedParty.balanceCategory}
                            </span>
                          </div>
                        )}
                        {selectedParty.balanceReason && (
                          <div>
                            <span className="font-semibold">
                              {language === 'ne' ? 'विवरण: ' : 'Remarks: '}
                            </span>
                            <span>{selectedParty.balanceReason}</span>
                          </div>
                        )}
                      </div>
                    )}
                    {pBal > 0 ? (
                      <label className="flex items-center space-x-2 cursor-pointer text-stone-700">
                        <input
                          type="checkbox"
                          checked={applyPartyBalance}
                          onChange={(e) => setApplyPartyBalance(e.target.checked)}
                          className="w-4 h-4 text-emerald-600 rounded focus:ring-emerald-500"
                        />
                        <span>
                          {language === 'ne'
                            ? 'यो रकमबाट पार्टीको बाँकी खाता हिसाब (तिर्न/लिन बाँकी) घटाउनुहोस्'
                            : 'Deduct this payment from party pending Khata balance'}
                        </span>
                      </label>
                    ) : (
                      <p className="text-[11px] text-emerald-800">
                        {language === 'ne'
                          ? 'हाल बाँकी रकम छैन (हिसाब चुक्ता छ)। यो रकम सीधै कारोबार, खाता र आम्दानी/खर्चमा जोडिनेछ।'
                          : 'No pending balance (account is settled). This payment will be recorded directly in transactions and cash/bank.'}
                      </p>
                    )}
                  </div>
                );
              })()}

              <div>
                <label className="block text-sm font-medium text-stone-700 mb-1">
                  {t.notes}
                </label>
                <textarea
                  value={formData.notes}
                  onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                  rows={2}
                  className="w-full px-4 py-2 border border-stone-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              {batches.length > 0 && (
                <div>
                  <label className="block text-sm font-medium text-stone-700 mb-1">
                    {t.linkedBatch ||
                      (language === 'ne'
                        ? 'सम्बन्धित पशुपन्छी / ब्याच (ऐच्छिक)'
                        : 'Linked Livestock / Batch (Optional)')}
                  </label>
                  <select
                    value={formData.batchId}
                    onChange={(e) => setFormData({ ...formData, batchId: e.target.value })}
                    className="w-full px-4 py-2 bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 text-sm"
                  >
                    <option value="">
                      {language === 'ne'
                        ? '-- ब्याच छान्नुहोस् (ऐच्छिक) --'
                        : '-- Select Batch (Optional) --'}
                    </option>
                    {batches
                      .filter((b) => b.status !== 'COMPLETED' || b.id === formData.batchId)
                      .map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.batchName}
                        </option>
                      ))}
                  </select>
                </div>
              )}

              {/* Bill / Receipt Attachment Section */}
              <div className="bg-stone-50 p-4 rounded-xl border border-stone-200 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <span className="text-sm font-semibold text-stone-800 flex items-center gap-1.5">
                      <Paperclip size={15} className="text-emerald-600" />
                      <span>
                        {t.attachBillReceipt ||
                          (language === 'ne'
                            ? 'बिल / रसिद संलग्न गर्नुहोस् (ऐच्छिक)'
                            : 'Attach Bill / Receipt (Optional)')}
                      </span>
                    </span>
                    <p className="text-[11px] text-stone-500 mt-0.5">
                      {language === 'ne'
                        ? 'यहाँ अपलोड गरिएको बिल स्वतः "ग्यालरी तथा बिल भर्पाई" मा पनि सुरक्षित हुनेछ।'
                        : 'Uploaded bills are automatically saved in Gallery & Receipts.'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <input
                      type="file"
                      accept="image/*,application/pdf"
                      ref={billInputRef}
                      onChange={onBillFileChange}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => billInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-stone-300 hover:bg-stone-100 text-stone-700 rounded-lg text-xs font-semibold transition-colors"
                    >
                      <UploadCloud size={14} />
                      <span>
                        {t.chooseFromDevice ||
                          (language === 'ne' ? 'फाइल छान्नुहोस्' : 'Choose File')}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={onCameraBillCapture}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 text-emerald-700 rounded-lg text-xs font-semibold transition-colors"
                    >
                      <CameraIcon size={14} />
                      <span>{language === 'ne' ? 'फोटो खिच्नुहोस्' : 'Camera'}</span>
                    </button>
                  </div>
                </div>

                {(pendingReceiptPreview || (existingReceiptUrl && !receiptRemoved)) && (
                  <div className="flex items-center justify-between gap-3 p-2.5 bg-white rounded-xl border border-stone-200">
                    <div className="flex items-center gap-3 min-w-0">
                      {pendingReceiptPreview === 'PDF_PREVIEW' ||
                      (!pendingReceiptPreview && existingReceiptType === 'pdf') ? (
                        <div className="w-12 h-12 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center shrink-0 border border-rose-100">
                          <FileText size={22} />
                        </div>
                      ) : (
                        <img
                          src={pendingReceiptPreview || existingReceiptUrl || ''}
                          alt="Bill preview"
                          className="w-12 h-12 rounded-lg object-cover border border-stone-200 shrink-0"
                        />
                      )}
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-stone-800 truncate">
                          {pendingReceiptFile?.name ||
                            existingReceiptName ||
                            (language === 'ne' ? 'संलग्न बिल' : 'Attached Bill')}
                        </p>
                        <p className="text-[11px] text-emerald-600 font-medium">
                          {pendingReceiptFile
                            ? language === 'ne'
                              ? 'सेभ गर्दा ग्यालरीमा अपलोड हुनेछ'
                              : 'Ready to save to Gallery & Receipts'
                            : language === 'ne'
                            ? 'पहिले नै संलग्न बिल'
                            : 'Already attached'}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {(existingReceiptUrl ||
                        (pendingReceiptPreview && pendingReceiptPreview !== 'PDF_PREVIEW')) && (
                        <button
                          type="button"
                          onClick={() =>
                            onPreviewPendingBill({
                              url:
                                (pendingReceiptPreview && pendingReceiptPreview !== 'PDF_PREVIEW'
                                  ? pendingReceiptPreview
                                  : existingReceiptUrl) || '',
                              name: pendingReceiptFile?.name || existingReceiptName || 'Bill',
                              type:
                                pendingReceiptPreview === 'PDF_PREVIEW'
                                  ? 'pdf'
                                  : existingReceiptType || 'image',
                            })
                          }
                          className="p-1.5 text-stone-500 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg"
                          title={t.viewBill || 'View Bill'}
                        >
                          <Eye size={15} />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={onRemoveBill}
                        className="p-1.5 text-stone-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg"
                        title={t.removeBill || 'Remove Bill'}
                      >
                        <X size={15} />
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {formData.type === 'EXPENSE' && (
                <div className="bg-stone-50 p-4 rounded-xl border border-stone-200 mt-4 space-y-4">
                  <label className="flex items-center space-x-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formData.addToInventory}
                      onChange={(e) =>
                        setFormData({ ...formData, addToInventory: e.target.checked })
                      }
                      className="w-4 h-4 text-emerald-600 rounded focus:ring-emerald-500"
                    />
                    <span className="font-medium text-stone-800">
                      {t.addToInventory || 'Add to Inventory Stock'}
                    </span>
                  </label>

                  {formData.addToInventory && (
                    <div className="grid grid-cols-2 gap-4 animate-in fade-in zoom-in-95 duration-200">
                      <div>
                        <label className="block text-sm font-medium text-stone-700 mb-1">
                          {t.itemName}
                        </label>
                        <input
                          type="text"
                          required
                          value={formData.inventoryItemName}
                          onChange={(e) =>
                            setFormData({ ...formData, inventoryItemName: e.target.value })
                          }
                          className="w-full px-4 py-2 border border-stone-200 rounded-xl focus:ring-2 focus:ring-emerald-500"
                          placeholder="e.g. Fish Feed"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-stone-700 mb-1">
                          Quantity (परिमाण)
                        </label>
                        <input
                          type="number"
                          required
                          min="0"
                          step="0.01"
                          value={formData.quantity}
                          onChange={(e) => setFormData({ ...formData, quantity: e.target.value })}
                          className="w-full px-4 py-2 border border-stone-200 rounded-xl focus:ring-2 focus:ring-emerald-500"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-stone-700 mb-1">
                          {t.unit}
                        </label>
                        <select
                          value={formData.unit}
                          onChange={(e) => setFormData({ ...formData, unit: e.target.value })}
                          className="w-full px-4 py-2 border border-stone-200 rounded-xl focus:ring-2 focus:ring-emerald-500"
                        >
                          <option value="kg">kg (किलो)</option>
                          <option value="ltr">ltr (लिटर)</option>
                          <option value="bag">bag (बोरा)</option>
                          <option value="packet">packet (प्याकेट)</option>
                          <option value="pcs">pcs (गोटा)</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-stone-700 mb-1">
                          {t.unitPrice}
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={formData.unitPrice}
                          onChange={(e) =>
                            setFormData({ ...formData, unitPrice: e.target.value })
                          }
                          className="w-full px-4 py-2 border border-stone-200 rounded-xl focus:ring-2 focus:ring-emerald-500"
                          placeholder="Auto-calculated if blank"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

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
                  disabled={isSavingTx}
                  className="flex items-center space-x-2 px-5 py-2.5 bg-emerald-600 text-white font-medium hover:bg-emerald-700 disabled:opacity-60 rounded-xl transition-colors"
                >
                  <Save size={18} />
                  <span>{isSavingTx ? t.saving || 'Saving...' : t.saveEntry}</span>
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
