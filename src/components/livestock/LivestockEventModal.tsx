import React, { useState, useEffect } from 'react';
import { X, AlertCircle, UserPlus, Check, Loader2, Landmark } from 'lucide-react';
import { BankAccount, Batch, Party } from '../../types';
import NepaliDatePicker from '../NepaliDatePicker';
import { QuickEventType, getAliveCount } from './livestockUtils';

export interface LivestockEventFormState {
  quantity: string;
  dateBS: string;
  partyId: string;
  partyName: string;
  amount: string;
  receivedAmount: string;
  paymentMethod: 'CASH' | 'BANK' | 'WALLET';
  accountId: string;
  addCreditDueToParty: boolean;
  notes: string;
}

interface LivestockEventModalProps {
  eventTargetBatch: Batch | null;
  eventType: QuickEventType;
  eventForm: LivestockEventFormState;
  setEventForm: React.Dispatch<React.SetStateAction<LivestockEventFormState>>;
  eventError: string | null;
  isSavingEvent: boolean;
  buyers: Party[];
  suppliers: Party[];
  accounts: BankAccount[];
  mortalityQuickReasons: string[];
  onQuickAddBuyer: (data: { name: string; phone: string; address: string }) => Promise<{ id: string; name: string } | null>;
  onQuickAddAccount?: (data: {
    name: string;
    type: 'CASH' | 'BANK' | 'WALLET';
    bankName?: string;
    accountNumber?: string;
  }) => Promise<{ id: string; name: string; type: 'CASH' | 'BANK' | 'WALLET' } | null>;
  onClose: () => void;
  onSave: (
    e: React.FormEvent | null,
    saveMode?: 'SAVE_ONLY' | 'SAVE_AND_TX',
    pendingNewBuyer?: { name: string; phone: string; address: string } | null
  ) => void;
  language: 'en' | 'ne';
  t: any;
}

export default function LivestockEventModal({
  eventTargetBatch,
  eventType,
  eventForm,
  setEventForm,
  eventError,
  isSavingEvent,
  buyers,
  suppliers,
  accounts,
  mortalityQuickReasons,
  onQuickAddBuyer,
  onQuickAddAccount,
  onClose,
  onSave,
  language,
  t,
}: LivestockEventModalProps) {
  const [isAddingBuyer, setIsAddingBuyer] = useState(false);
  const [newBuyerName, setNewBuyerName] = useState('');
  const [newBuyerPhone, setNewBuyerPhone] = useState('');
  const [newBuyerAddress, setNewBuyerAddress] = useState('');
  const [isCreatingBuyer, setIsCreatingBuyer] = useState(false);
  const [buyerAddError, setBuyerAddError] = useState<string | null>(null);
  const [receivedManuallyEdited, setReceivedManuallyEdited] = useState(false);
  const [recentlyAddedBuyer, setRecentlyAddedBuyer] = useState<{ id: string; name: string; phone?: string } | null>(null);

  const [isAddingAccount, setIsAddingAccount] = useState(false);
  const [newAccName, setNewAccName] = useState('');
  const [newAccBankName, setNewAccBankName] = useState('');
  const [newAccNumber, setNewAccNumber] = useState('');
  const [isCreatingAccount, setIsCreatingAccount] = useState(false);
  const [accountAddError, setAccountAddError] = useState<string | null>(null);

  useEffect(() => {
    setIsAddingBuyer(false);
    setNewBuyerName('');
    setNewBuyerPhone('');
    setNewBuyerAddress('');
    setBuyerAddError(null);
    setRecentlyAddedBuyer(null);
    setReceivedManuallyEdited(false);
    setIsAddingAccount(false);
    setNewAccName('');
    setNewAccBankName('');
    setNewAccNumber('');
    setAccountAddError(null);
  }, [eventTargetBatch?.id, eventType]);

  if (!eventTargetBatch) return null;

  const totalAmt = Math.max(0, Number(eventForm.amount) || 0);
  const receivedAmt = Math.max(0, Number(eventForm.receivedAmount) || 0);
  const remainingAmt = eventType === 'SALE' ? Math.max(0, totalAmt - receivedAmt) : 0;

  const activeAccounts = accounts.filter((a) => a.status !== 'INACTIVE');
  const matchingAccounts = activeAccounts.filter((a) => a.type === eventForm.paymentMethod);

  const handleCreateBuyer = async () => {
    if (!newBuyerName.trim()) {
      setBuyerAddError(language === 'ne' ? 'कृपया क्रेताको नाम लेख्नुहोस्।' : 'Please enter buyer name.');
      return;
    }
    setIsCreatingBuyer(true);
    setBuyerAddError(null);
    try {
      const created = await onQuickAddBuyer({
        name: newBuyerName.trim(),
        phone: newBuyerPhone.trim(),
        address: newBuyerAddress.trim(),
      });
      if (created) {
        setRecentlyAddedBuyer({ id: created.id, name: created.name, phone: newBuyerPhone.trim() });
        setEventForm((prev) => ({
          ...prev,
          partyId: created.id,
          partyName: created.name,
        }));
        setIsAddingBuyer(false);
        setNewBuyerName('');
        setNewBuyerPhone('');
        setNewBuyerAddress('');
      }
    } catch (err: any) {
      setBuyerAddError(err?.message || (language === 'ne' ? 'क्रेता थप्न सकिएन।' : 'Failed to add buyer.'));
    } finally {
      setIsCreatingBuyer(false);
    }
  };

  const pendingNewBuyer =
    eventType === 'SALE' && isAddingBuyer && newBuyerName.trim()
      ? {
          name: newBuyerName.trim(),
          phone: newBuyerPhone.trim(),
          address: newBuyerAddress.trim(),
        }
      : null;

  const hasBuyerSelectedOrPending = Boolean(eventForm.partyId || pendingNewBuyer);

  const buyerOptions =
    recentlyAddedBuyer && !buyers.some((b) => b.id === recentlyAddedBuyer.id)
      ? [
          {
            id: recentlyAddedBuyer.id,
            name: recentlyAddedBuyer.name,
            phone: recentlyAddedBuyer.phone || '',
          } as Party,
          ...buyers,
        ]
      : buyers;

  const handleCreateAccount = async () => {
    if (!onQuickAddAccount) return;
    if (!newAccName.trim()) {
      setAccountAddError(language === 'ne' ? 'कृपया खाताको नाम लेख्नुहोस्।' : 'Please enter account name.');
      return;
    }
    setIsCreatingAccount(true);
    setAccountAddError(null);
    try {
      const created = await onQuickAddAccount({
        name: newAccName.trim(),
        type: eventForm.paymentMethod,
        bankName: newAccBankName.trim(),
        accountNumber: newAccNumber.trim(),
      });
      if (created) {
        setEventForm((prev) => ({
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

  const showPaymentSection =
    eventType === 'SALE' ? totalAmt > 0 && receivedAmt > 0 : totalAmt > 0;

  return (
    <div className="fixed inset-0 z-50 bg-stone-900/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white rounded-2xl w-full max-w-lg max-h-[92dvh] overflow-y-auto shadow-2xl border border-stone-200">
        <div className="sticky top-0 bg-white z-10 flex items-center justify-between px-5 py-4 border-b border-stone-200">
          <div>
            <h2 className="text-lg font-bold text-stone-800">
              {eventType === 'MORTALITY'
                ? t.recordMortality || 'Record Death'
                : eventType === 'SALE'
                ? t.recordSale || 'Record Sale'
                : t.recordAddition || 'Add Stock'}
            </h2>
            <p className="text-xs text-stone-500 mt-0.5">
              {eventTargetBatch.batchName} · {t.currentAlive || 'Alive'}:{' '}
              <strong className="text-emerald-700 tabular-nums">
                {getAliveCount(eventTargetBatch)}
              </strong>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-stone-400 hover:text-stone-600 hover:bg-stone-100 rounded-lg"
          >
            <X size={20} />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            if (eventType === 'SALE' && totalAmt > 0) {
              onSave(e, 'SAVE_AND_TX', pendingNewBuyer);
            } else {
              onSave(e, 'SAVE_ONLY', pendingNewBuyer);
            }
          }}
          className="p-5 space-y-4"
        >
          {eventError && (
            <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-sm rounded-xl flex items-center gap-2">
              <AlertCircle size={16} className="shrink-0" />
              <span>{eventError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-stone-600 mb-1.5">
                {language === 'ne' ? 'संख्या' : 'Quantity'} *
              </label>
              <input
                type="number"
                min="1"
                max={eventType === 'ADDITION' ? undefined : getAliveCount(eventTargetBatch)}
                required
                autoFocus
                value={eventForm.quantity}
                onChange={(e) => setEventForm({ ...eventForm, quantity: e.target.value })}
                placeholder="1"
                className="w-full px-3.5 py-2.5 border border-stone-200 rounded-xl text-sm font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-600 mb-1.5">
                {t.date || 'Date (B.S.)'} *
              </label>
              <NepaliDatePicker
                value={eventForm.dateBS}
                onChange={(d) => setEventForm({ ...eventForm, dateBS: d })}
              />
            </div>
          </div>

          {eventType === 'MORTALITY' && (
            <div>
              <label className="block text-xs font-semibold text-stone-600 mb-1.5">
                {t.causeNotes || 'Cause / Notes'}
              </label>
              <div className="flex flex-wrap gap-1.5 mb-2">
                {mortalityQuickReasons.map((reason) => (
                  <button
                    type="button"
                    key={reason}
                    onClick={() => setEventForm({ ...eventForm, notes: reason })}
                    className={`px-2.5 py-1 rounded-lg text-xs border transition-colors ${
                      eventForm.notes === reason
                        ? 'bg-rose-600 text-white border-rose-600'
                        : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                    }`}
                  >
                    {reason}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={eventForm.notes}
                onChange={(e) => setEventForm({ ...eventForm, notes: e.target.value })}
                placeholder={
                  language === 'ne' ? 'मृत्युको कारण लेख्नुहोस्...' : 'Enter cause or remarks...'
                }
                className="w-full px-3.5 py-2 border border-stone-200 rounded-xl text-sm"
              />
            </div>
          )}

          {(eventType === 'SALE' || eventType === 'ADDITION') && (
            <>
              {/* Buyer / Supplier Selector + Inline Quick Add Buyer */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-semibold text-stone-600">
                    {eventType === 'SALE'
                      ? language === 'ne'
                        ? 'क्रेता / ग्राहक (Buyer)'
                        : 'Buyer / Customer'
                      : t.purchasedFromSupplier || 'Supplier'}
                    {eventType === 'SALE' && remainingAmt > 0 && (
                      <span className="text-rose-600 ml-1">*</span>
                    )}
                  </label>
                  {eventType === 'SALE' && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsAddingBuyer((v) => !v);
                        setBuyerAddError(null);
                      }}
                      className="inline-flex items-center gap-1 text-xs font-bold text-indigo-600 hover:text-indigo-700"
                    >
                      <UserPlus size={13} />
                      <span>
                        {isAddingBuyer
                          ? language === 'ne'
                            ? 'बन्द गर्नुहोस्'
                            : 'Close'
                          : language === 'ne'
                          ? '+ नयाँ क्रेता थप्नुहोस्'
                          : '+ Add Buyer'}
                      </span>
                    </button>
                  )}
                </div>

                <select
                  value={eventForm.partyId}
                  onChange={(e) => {
                    const list = eventType === 'SALE' ? buyerOptions : suppliers;
                    const found = list.find((p) => p.id === e.target.value);
                    setEventForm({
                      ...eventForm,
                      partyId: e.target.value,
                      partyName: found ? found.name : '',
                    });
                    if (e.target.value) {
                      setIsAddingBuyer(false);
                      setNewBuyerName('');
                      setNewBuyerPhone('');
                      setNewBuyerAddress('');
                    }
                  }}
                  className="w-full px-3 py-2.5 border border-stone-200 rounded-xl text-sm bg-white"
                >
                  <option value="">
                    {language === 'ne' ? '-- क्रेता / पार्टी छान्नुहोस् --' : '-- Select Party (Optional) --'}
                  </option>
                  {(eventType === 'SALE' ? buyerOptions : suppliers).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.partyCode ? `[${p.partyCode}] ` : ''}{p.name}{p.phone ? ` (${p.phone})` : ''}
                    </option>
                  ))}
                </select>
                {eventType === 'SALE' && eventForm.partyId && (
                  <p className="mt-1.5 text-[11px] font-semibold text-emerald-700 flex items-center gap-1">
                    <Check size={12} />
                    <span>
                      {language === 'ne'
                        ? `छानिएको क्रेता: ${eventForm.partyName || buyerOptions.find((b) => b.id === eventForm.partyId)?.name || ''}`
                        : `Selected Buyer: ${eventForm.partyName || buyerOptions.find((b) => b.id === eventForm.partyId)?.name || ''}`}
                    </span>
                  </p>
                )}

                {/* Inline Quick Add Buyer Card */}
                {eventType === 'SALE' && isAddingBuyer && (
                  <div className="mt-2.5 p-3.5 bg-indigo-50/70 border border-indigo-200 rounded-xl space-y-2.5">
                    <div className="text-xs font-bold text-indigo-900 flex items-center gap-1.5">
                      <UserPlus size={14} />
                      <span>
                        {language === 'ne' ? 'नयाँ क्रेता / ग्राहक विवरण' : 'Quick Add New Buyer'}
                      </span>
                    </div>
                    {buyerAddError && (
                      <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 px-2.5 py-1.5 rounded-lg">
                        {buyerAddError}
                      </div>
                    )}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={newBuyerName}
                        onChange={(e) => setNewBuyerName(e.target.value)}
                        placeholder={language === 'ne' ? 'क्रेताको नाम *' : 'Buyer Name *'}
                        className="w-full px-3 py-2 bg-white border border-indigo-200 rounded-lg text-xs font-medium"
                      />
                      <input
                        type="text"
                        value={newBuyerPhone}
                        onChange={(e) => setNewBuyerPhone(e.target.value)}
                        placeholder={language === 'ne' ? 'फोन नम्बर' : 'Phone Number'}
                        className="w-full px-3 py-2 bg-white border border-indigo-200 rounded-lg text-xs"
                      />
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={newBuyerAddress}
                        onChange={(e) => setNewBuyerAddress(e.target.value)}
                        placeholder={language === 'ne' ? 'ठेगाना (ऐच्छिक)' : 'Address (Optional)'}
                        className="flex-1 px-3 py-2 bg-white border border-indigo-200 rounded-lg text-xs"
                      />
                      <div className="flex gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setIsAddingBuyer(false)}
                          className="px-3 py-1.5 bg-white border border-stone-200 text-stone-600 rounded-lg text-xs font-semibold"
                        >
                          {t.cancel || 'Cancel'}
                        </button>
                        <button
                          type="button"
                          disabled={isCreatingBuyer}
                          onClick={handleCreateBuyer}
                          className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold inline-flex items-center gap-1 disabled:opacity-50"
                        >
                          {isCreatingBuyer ? (
                            <Loader2 size={13} className="animate-spin" />
                          ) : (
                            <Check size={13} />
                          )}
                          <span>{language === 'ne' ? 'थप्नुहोस्' : 'Add Buyer'}</span>
                        </button>
                      </div>
                    </div>
                    {newBuyerName.trim() && (
                      <p className="text-[11px] text-indigo-800 bg-indigo-100/70 px-2.5 py-1.5 rounded-lg font-medium">
                        {language === 'ne'
                          ? `✓ "${newBuyerName.trim()}" लाई "थप्नुहोस्" नथिचे पनि बिक्री सेभ गर्दा स्वतः क्रेता/ग्राहक सूची र बिक्री विवरणमा थपिनेछ।`
                          : `✓ "${newBuyerName.trim()}" will be added automatically to Buyers & sale details when you save.`}
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* Amount Breakdown: Sale has Total, Received, Remaining; Addition has Total Cost */}
              {eventType === 'SALE' ? (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-stone-600 mb-1.5">
                      {language === 'ne' ? 'जम्मा रकम (रु.)' : 'Total Amount (Rs.)'} *
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={eventForm.amount}
                      onChange={(e) => {
                        const val = e.target.value;
                        setEventForm((prev) => ({
                          ...prev,
                          amount: val,
                          receivedAmount: receivedManuallyEdited ? prev.receivedAmount : val,
                        }));
                      }}
                      placeholder="0"
                      className="w-full px-3 py-2.5 border border-stone-200 rounded-xl text-sm font-bold tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-emerald-700 mb-1.5">
                      {language === 'ne' ? 'प्राप्त रकम (रु.)' : 'Received Amount (Rs.)'}
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={eventForm.receivedAmount}
                      onChange={(e) => {
                        setReceivedManuallyEdited(true);
                        setEventForm((prev) => ({
                          ...prev,
                          receivedAmount: e.target.value,
                        }));
                      }}
                      placeholder="0"
                      className="w-full px-3 py-2.5 border border-emerald-200 bg-emerald-50/40 rounded-xl text-sm font-bold text-emerald-800 tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-rose-700 mb-1.5">
                      {language === 'ne' ? 'बाँकी रकम (उधारो)' : 'Remaining (Due)'}
                    </label>
                    <div
                      className={`w-full px-3 py-2.5 border rounded-xl text-sm font-extrabold tabular-nums ${
                        remainingAmt > 0
                          ? 'border-rose-200 bg-rose-50 text-rose-700'
                          : 'border-stone-200 bg-stone-50 text-stone-500'
                      }`}
                    >
                      Rs. {remainingAmt.toLocaleString()}
                    </div>
                  </div>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-semibold text-stone-600 mb-1.5">
                    {language === 'ne' ? 'जम्मा खर्च रकम (रु.)' : 'Purchase Cost (Rs.)'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={eventForm.amount}
                    onChange={(e) => setEventForm({ ...eventForm, amount: e.target.value })}
                    placeholder="0"
                    className="w-full px-3.5 py-2.5 border border-stone-200 rounded-xl text-sm tabular-nums"
                  />
                </div>
              )}

              {/* Payment Account + Due Notice */}
              {(showPaymentSection || (totalAmt > 0 && remainingAmt > 0) || (totalAmt > 0 && hasBuyerSelectedOrPending)) && (
                <div className="p-3 bg-stone-50 border border-stone-200 rounded-xl space-y-2.5">
                  {showPaymentSection && (
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-xs font-bold text-stone-700">
                          {eventType === 'SALE'
                            ? language === 'ne'
                              ? `प्राप्त रकम (Rs. ${receivedAmt.toLocaleString()}) जम्मा हुने खाता:`
                              : `Deposit Rs. ${receivedAmt.toLocaleString()} Into Account:`
                            : language === 'ne'
                            ? 'भुक्तानी खाता (यदि Transaction मा थप्ने हो भने):'
                            : 'Payment Account (if clicking "Save & Add to Transaction"):'}
                        </div>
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

                      <div className="grid grid-cols-3 gap-1.5">
                        {(['CASH', 'BANK', 'WALLET'] as const).map((pm) => (
                          <button
                            type="button"
                            key={pm}
                            onClick={() => {
                              const nextMatch = activeAccounts.find((a) => a.type === pm);
                              setEventForm({
                                ...eventForm,
                                paymentMethod: pm,
                                accountId: nextMatch?.id || '',
                              });
                            }}
                            className={`py-1.5 px-2 rounded-lg text-xs font-semibold border ${
                              eventForm.paymentMethod === pm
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

                      <div>
                        <label className="block text-[11px] font-semibold text-stone-500 mb-1">
                          {language === 'ne'
                            ? 'सम्बन्धित खाता छान्नुहोस् (Cash / Bank / Wallet)'
                            : 'Select Specific Account'}
                        </label>
                        {matchingAccounts.length > 0 ? (
                          <select
                            value={eventForm.accountId || matchingAccounts[0].id}
                            onChange={(e) =>
                              setEventForm({ ...eventForm, accountId: e.target.value })
                            }
                            className="w-full px-3 py-2 bg-white border border-stone-300 rounded-lg text-xs font-semibold text-stone-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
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
                          <div className="px-3 py-2 bg-amber-50 border border-amber-200 rounded-lg text-[11px] text-amber-800 flex items-center justify-between gap-2">
                            <span>
                              {language === 'ne'
                                ? `कुनै ${eventForm.paymentMethod} खाता भेटिएन — सेभ गर्दा स्वतः खाता बन्नेछ वा नयाँ थप्नुहोस्।`
                                : `No ${eventForm.paymentMethod} account yet — a default one will be created or add one now.`}
                            </span>
                          </div>
                        )}
                      </div>

                      {isAddingAccount && onQuickAddAccount && (
                        <div className="p-3 bg-emerald-50/80 border border-emerald-200 rounded-xl space-y-2">
                          <div className="text-xs font-bold text-emerald-900">
                            {language === 'ne'
                              ? `नयाँ ${eventForm.paymentMethod} खाता थप्नुहोस्`
                              : `Quick Add ${eventForm.paymentMethod} Account`}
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
                              eventForm.paymentMethod === 'CASH'
                                ? language === 'ne'
                                  ? 'खाताको नाम (जस्तै: मुख्य नगद बाकस) *'
                                  : 'Account Name (e.g. Main Cash Box) *'
                                : eventForm.paymentMethod === 'BANK'
                                ? language === 'ne'
                                  ? 'बैंक खाताको नाम (जस्तै: Nabil Bank) *'
                                  : 'Account Name (e.g. Nabil Bank) *'
                                : language === 'ne'
                                ? 'वालेटको नाम (जस्तै: eSewa / Khalti) *'
                                : 'Wallet Name (e.g. eSewa / Khalti) *'
                            }
                            className="w-full px-3 py-1.5 bg-white border border-emerald-200 rounded-lg text-xs font-medium"
                          />
                          {eventForm.paymentMethod !== 'CASH' && (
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

                  {eventType === 'SALE' && remainingAmt > 0 && (
                    <div
                      className={`text-xs p-2.5 rounded-lg border ${
                        hasBuyerSelectedOrPending
                          ? 'bg-amber-50 border-amber-200 text-amber-800'
                          : 'bg-rose-50 border-rose-200 text-rose-700'
                      }`}
                    >
                      {hasBuyerSelectedOrPending
                        ? language === 'ne'
                          ? `बाँकी रकम Rs. ${remainingAmt.toLocaleString()} क्रेता${pendingNewBuyer ? ` "${pendingNewBuyer.name}"` : ''} को खाता (लिन बाँकी / उधारो) मा थपिनेछ।`
                          : `Remaining Rs. ${remainingAmt.toLocaleString()} will be added to Buyer${pendingNewBuyer ? ` "${pendingNewBuyer.name}"` : ''}'s Khata due.`
                        : language === 'ne'
                        ? 'बाँकी रकम (उधारो) भएकोले कृपया माथिबाट क्रेता/ग्राहक छान्नुहोस् वा नयाँ थप्नुहोस्।'
                        : 'Please select or add a Buyer above to track the remaining due balance.'}
                    </div>
                  )}

                  {hasBuyerSelectedOrPending && eventType === 'SALE' && remainingAmt > 0 && (
                    <label className="flex items-start gap-2 pt-2 border-t border-stone-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={eventForm.addCreditDueToParty}
                        onChange={(e) =>
                          setEventForm({ ...eventForm, addCreditDueToParty: e.target.checked })
                        }
                        className="mt-0.5 rounded border-stone-400 text-amber-600 focus:ring-amber-500"
                      />
                      <span className="text-xs text-stone-700 font-medium">
                        {language === 'ne'
                          ? `बाँकी रकम (Rs. ${remainingAmt.toLocaleString()}) क्रेताको खातामा (लिन बाँकी / उधारो) अनिवार्य जोड्नुहोस्`
                          : `Always add remaining balance (Rs. ${remainingAmt.toLocaleString()}) to Buyer Khata due`}
                      </span>
                    </label>
                  )}
                  {hasBuyerSelectedOrPending && eventType === 'ADDITION' && (
                    <label className="flex items-start gap-2 pt-2 border-t border-stone-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={eventForm.addCreditDueToParty}
                        onChange={(e) =>
                          setEventForm({ ...eventForm, addCreditDueToParty: e.target.checked })
                        }
                        className="mt-0.5 rounded border-stone-400 text-amber-600 focus:ring-amber-500"
                      />
                      <span className="text-xs text-stone-700">
                        {language === 'ne'
                          ? 'उधारो हो भने "सेभ मात्र गर्नुहोस्" थिच्दा पार्टीको खातामा मात्र जोड्नुहोस् (Transaction नबनाई)'
                          : 'If unpaid/credit, add to Party Khata only when clicking "Save Only" (no Transaction created)'}
                      </span>
                    </label>
                  )}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-stone-600 mb-1.5">
                  {t.notes || 'Notes'}
                </label>
                <input
                  type="text"
                  value={eventForm.notes}
                  onChange={(e) => setEventForm({ ...eventForm, notes: e.target.value })}
                  placeholder={language === 'ne' ? 'तौल वा थप विवरण...' : 'Weight or additional notes...'}
                  className="w-full px-3.5 py-2 border border-stone-200 rounded-xl text-sm"
                />
              </div>
            </>
          )}

          <div className="flex flex-wrap justify-end gap-2.5 pt-2 border-t border-stone-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-stone-200 text-stone-600 font-semibold text-sm hover:bg-stone-50"
            >
              {t.cancel || 'Cancel'}
            </button>
            {eventType === 'MORTALITY' ? (
              <button
                type="submit"
                disabled={isSavingEvent}
                className="px-5 py-2.5 rounded-xl text-white font-semibold text-sm disabled:opacity-50 bg-rose-600 hover:bg-rose-700"
              >
                {isSavingEvent ? t.saving || 'Saving...' : t.save || 'Save'}
              </button>
            ) : eventType === 'SALE' ? (
              <>
                <button
                  type="button"
                  disabled={isSavingEvent}
                  onClick={() => onSave(null, 'SAVE_ONLY', pendingNewBuyer)}
                  className="px-3.5 py-2.5 rounded-xl border border-stone-300 text-stone-600 bg-white hover:bg-stone-50 font-medium text-xs sm:text-sm disabled:opacity-50"
                  title={
                    language === 'ne'
                      ? 'प्राप्त रकम कारोबार/आम्दानीमा नजोडी बिक्री इतिहासमा मात्र सेभ हुन्छ'
                      : 'Saves only to history without adding received cash to Transactions/Income'
                  }
                >
                  {isSavingEvent
                    ? t.saving || 'Saving...'
                    : language === 'ne'
                    ? 'रेकर्ड मात्र (Transaction नबनाई)'
                    : 'Log Only (No Transaction)'}
                </button>
                <button
                  type="submit"
                  disabled={isSavingEvent || totalAmt <= 0}
                  className="px-4 py-2.5 rounded-xl text-white font-semibold text-xs sm:text-sm disabled:opacity-50 bg-indigo-600 hover:bg-indigo-700 shadow-xs"
                >
                  {isSavingEvent
                    ? t.saving || 'Saving...'
                    : language === 'ne'
                    ? 'बिक्री सेभ गरी खाता/कारोबारमा जोड्नुहोस्'
                    : 'Save Sale & Record to Account'}
                </button>
              </>
            ) : (
              <>
                <button
                  type="submit"
                  disabled={isSavingEvent}
                  className="px-4 py-2.5 rounded-xl border border-emerald-600 text-emerald-700 bg-emerald-50 hover:bg-emerald-100 font-semibold text-sm disabled:opacity-50"
                >
                  {isSavingEvent
                    ? t.saving || 'Saving...'
                    : language === 'ne'
                    ? 'सेभ मात्र गर्नुहोस्'
                    : 'Save Only'}
                </button>
                <button
                  type="button"
                  disabled={isSavingEvent || totalAmt <= 0}
                  onClick={() => onSave(null, 'SAVE_AND_TX')}
                  className="px-4 py-2.5 rounded-xl text-white font-semibold text-sm disabled:opacity-50 bg-sky-600 hover:bg-sky-700"
                >
                  {isSavingEvent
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
