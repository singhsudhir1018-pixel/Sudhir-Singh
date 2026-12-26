import React from 'react';
import { useState, useEffect, useRef } from 'react';
import { useAppStore } from '../store';
import { translations } from '../lib/translations';
import { Party, Partner, BankAccount } from '../types';
import AddContributionModal from '../components/AddContributionModal';
import PartnerLedgerModal from '../components/PartnerLedgerModal';
import FinancialSummaryHeader from '../components/FinancialSummaryHeader';
import PartyKhataModal from '../components/PartyKhataModal';
import NepaliDatePicker from '../components/NepaliDatePicker';
import { ErrorBoundary } from '../components/ErrorBoundary';
import NepaliDate from 'nepali-datetime';
import { collection, onSnapshot, query, where, addDoc, updateDoc, deleteDoc, doc, runTransaction, writeBatch } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { compressImage } from '../lib/imageUtils';
import { useFormatters } from '../hooks/useFormatters';
import { sortTransactionsDesc, sortTransactionsAsc } from '../lib/nepaliDateHelper';
import { generateNextPartyCode, computeMissingPartyCodes } from '../lib/partyCodeHelper';
import { 
  Users, Briefcase, Plus, Search, Edit2, Trash2, BookOpen, 
  ArrowUpRight, ArrowDownLeft, ArrowDown, ArrowUp, CheckCircle2, X, Save, TrendingUp, Upload, Loader2
} from 'lucide-react';

export default function Parties() {
  const { language, farmId } = useAppStore();
  const t = translations[language];
  const { formatDate, formatCurrency } = useFormatters();
  const [activeTab, setActiveTab] = useState<'BUYERS' | 'SUPPLIERS' | 'PARTNERS'>('BUYERS');
  const photoInputRef = React.useRef<HTMLInputElement>(null);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);

  const [parties, setParties] = useState<Party[]>([]);
  const [partners, setPartners] = useState<Partner[]>([]);
  const [accounts, setAccounts] = useState<BankAccount[]>([]);
  
  const [searchQuery, setSearchQuery] = useState('');
  
  const [isPartyModalOpen, setIsPartyModalOpen] = useState(false);
  const [isPartnerModalOpen, setIsPartnerModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [selectedPartnerForContrib, setSelectedPartnerForContrib] = useState<Partner | null>(null);
  const [selectedPartnerForLedger, setSelectedPartnerForLedger] = useState<Partner | null>(null);
  const [selectedPartyIdForKhata, setSelectedPartyIdForKhata] = useState<string | null>(null);
  const selectedPartyForKhata = parties.find(p => p.id === selectedPartyIdForKhata) || null;

  const [partySortDir, setPartySortDir] = useState<'DESC' | 'ASC'>('DESC');
  const backfilledPartyIdsRef = useRef<Set<string>>(new Set());

  const initialParty = { partyCode: '', name: '', type: 'BUYER' as 'BUYER' | 'SUPPLIER', phone: '', address: '', panVat: '', initialBalanceDateBS: new NepaliDate().format('YYYY MMMM DD') };
  const initialPartner = { name: '', investmentAmount: 0, profitSharePercentage: 0, phone: '', joiningDateBS: new NepaliDate().format('YYYY MMMM DD'), dividendPayable: 0, accountId: '', paymentMethod: 'CASH', email: '', address: '', photoUrl: '' };
  
  const [partyForm, setPartyForm] = useState(initialParty);
  const [partnerForm, setPartnerForm] = useState(initialPartner);
  const [partySaveError, setPartySaveError] = useState<string | null>(null);
  const [isSavingParty, setIsSavingParty] = useState(false);

  useEffect(() => {
    if (!farmId) return;

    const qParties = query(collection(db, 'parties'), where('farmId', '==', farmId));
    const unsubParties = onSnapshot(qParties, (snapshot) => {
      const data: Party[] = [];
      snapshot.forEach(doc => data.push({ id: doc.id, ...doc.data() } as Party));
      setParties(data);
    }, (error) => {
      console.warn("Firestore err", error.message);
    });

    const qPartners = query(collection(db, 'partners'), where('farmId', '==', farmId));
    const unsubPartners = onSnapshot(qPartners, (snapshot) => {
      const data: Partner[] = [];
      snapshot.forEach(doc => data.push({ id: doc.id, ...doc.data() } as Partner));
      data.sort((a, b) => (b.joiningDateBS || '').localeCompare(a.joiningDateBS || ''));
      setPartners(data);
    }, (error) => {
       console.warn("Firestore err", error.message);
    });

    const qAccounts = query(collection(db, 'bankAccounts'), where('farmId', '==', farmId));
    const unsubAccounts = onSnapshot(qAccounts, (snapshot) => {
      const data: BankAccount[] = [];
      snapshot.forEach(doc => data.push({ id: doc.id, ...doc.data() } as BankAccount));
      setAccounts(data);
    }, (error) => {
       console.warn("Firestore err", error.message);
    });

    return () => { unsubParties(); unsubPartners(); unsubAccounts(); };
  }, [farmId]);

  // One-time deterministic backfill of Unique IDs (CUS-001 / SUP-001) for existing parties missing partyCode
  useEffect(() => {
    if (!farmId || parties.length === 0) return;
    const missingMap = computeMissingPartyCodes(parties);
    const toWrite: Array<[string, string]> = [];
    missingMap.forEach((code, id) => {
      if (!backfilledPartyIdsRef.current.has(id)) {
        toWrite.push([id, code]);
        backfilledPartyIdsRef.current.add(id);
      }
    });
    if (toWrite.length === 0) return;

    const runBackfill = async () => {
      try {
        for (let i = 0; i < toWrite.length; i += 400) {
          const chunk = toWrite.slice(i, i + 400);
          const wb = writeBatch(db);
          chunk.forEach(([id, code]) => {
            wb.update(doc(db, 'parties', id), { partyCode: code });
          });
          await wb.commit();
        }
      } catch (err) {
        console.warn('Party code backfill error:', err);
        toWrite.forEach(([id]) => backfilledPartyIdsRef.current.delete(id));
      }
    };
    runBackfill();
  }, [farmId, parties]);

  const totalReceivables = parties.filter(p => p.type === 'BUYER').reduce((acc, curr) => acc + (Number(curr.pendingBalance) || 0), 0);
  const totalPayables = parties.filter(p => p.type === 'SUPPLIER').reduce((acc, curr) => acc + (Number(curr.pendingBalance) || 0), 0);
  const totalCapital = partners.reduce((acc, curr) => acc + (Number(curr.investmentAmount) || 0), 0);

  const buyersCount = parties.filter(p => p.type === 'BUYER').length;
  const suppliersCount = parties.filter(p => p.type === 'SUPPLIER').length;

  const filteredParties = parties
    .filter(p => 
      ((activeTab === 'BUYERS' && p.type === 'BUYER') ||
       (activeTab === 'SUPPLIERS' && p.type === 'SUPPLIER')) &&
      (
        (p.partyCode || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
        (p.name || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
        (p.phone || '').includes(searchQuery) ||
        (p.address || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
        (p.balanceCategory || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
        (p.balanceSubCategory || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
        (p.balanceReason || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
        (p.initialBalanceDateBS || '').toLowerCase().includes(searchQuery.toLowerCase())
      )
    )
    .sort((a, b) => {
      const cmp = partySortDir === 'DESC'
        ? sortTransactionsDesc(
            { dateBS: a.initialBalanceDateBS, createdAt: a.createdAt },
            { dateBS: b.initialBalanceDateBS, createdAt: b.createdAt }
          )
        : sortTransactionsAsc(
            { dateBS: a.initialBalanceDateBS, createdAt: a.createdAt },
            { dateBS: b.initialBalanceDateBS, createdAt: b.createdAt }
          );
      if (cmp !== 0) return cmp;
      return (a.name || '').localeCompare(b.name || '');
    });

  const handleSaveParty = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!farmId || isSavingParty) return;
    setIsSavingParty(true);
    setPartySaveError(null);
    try {
      const entryDateBS = partyForm.initialBalanceDateBS || new NepaliDate().format('YYYY MMMM DD');
      const resolvedPartyCode =
        partyForm.partyCode.trim().toUpperCase() ||
        generateNextPartyCode(parties, partyForm.type);

      const duplicate = parties.find(
        (p) =>
          p.id !== editingId &&
          (p.partyCode || '').trim().toUpperCase() === resolvedPartyCode
      );
      if (duplicate) {
        setPartySaveError(
          language === 'ne'
            ? `ID "${resolvedPartyCode}" पहिले नै "${duplicate.name}" को लागि प्रयोग भइसकेको छ।`
            : `ID "${resolvedPartyCode}" is already used by "${duplicate.name}".`
        );
        setIsSavingParty(false);
        return;
      }

      const profilePayload = {
        partyCode: resolvedPartyCode,
        name: partyForm.name.trim(),
        type: partyForm.type,
        phone: partyForm.phone.trim(),
        address: partyForm.address.trim(),
        panVat: partyForm.panVat.trim(),
        initialBalanceDateBS: entryDateBS,
      };

      if (editingId) {
        // Only update profile fields; preserve existing pendingBalance & ledger metadata
        await updateDoc(doc(db, 'parties', editingId), profilePayload);
      } else {
        await addDoc(collection(db, 'parties'), {
          farmId,
          ...profilePayload,
          pendingBalance: 0,
          advanceBalance: 0,
          initialBalance: 0,
          balanceCategory: '',
          balanceSubCategory: '',
          balanceReason: '',
          createdAt: Date.now(),
        });
      }
      setIsPartyModalOpen(false);
      setPartyForm(initialParty);
      setEditingId(null);
      setPartySaveError(null);
    } catch (err: any) {
      console.error(err);
      setPartySaveError(err?.message || (language === 'ne' ? 'सेभ गर्न समस्या भयो।' : 'Failed to save party.'));
    } finally {
      setIsSavingParty(false);
    }
  };


  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploadingPhoto(true);
    try {
      const dataUrl = await compressImage(file, 300, 300, 0.85);
      setPartnerForm(prev => ({ ...prev, photoUrl: dataUrl }));
    } catch (err) {
      console.error("Partner photo processing error:", err);
      alert(language === 'ne' ? "फोटो अपलोड गर्न सकिएन।" : "Failed to process photo.");
    } finally {
      setIsUploadingPhoto(false);
    }
  };
  const handleSavePartner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!farmId) return;
    try {
      const pAmt = Number(partnerForm.investmentAmount) || 0;
      const pShare = Number(partnerForm.profitSharePercentage) || 0;
      const pDiv = Number(partnerForm.dividendPayable) || 0;

      if (editingId) {
        await updateDoc(doc(db, 'partners', editingId), {
          name: partnerForm.name,
          investmentAmount: pAmt,
          profitSharePercentage: pShare,
          phone: partnerForm.phone,
          joiningDateBS: partnerForm.joiningDateBS,
          dividendPayable: pDiv,
          email: partnerForm.email || '',
          address: partnerForm.address || '',
          photoUrl: partnerForm.photoUrl || '',
        });
      } else {
        await runTransaction(db, async (transaction) => {
          let accRef: ReturnType<typeof doc> | null = null;
          let accSnap: any = null;
          if (partnerForm.accountId && pAmt > 0) {
            accRef = doc(db, 'bankAccounts', partnerForm.accountId);
            accSnap = await transaction.get(accRef);
          }

          const now = Date.now();
          const newPartnerRef = doc(collection(db, 'partners'));
          transaction.set(newPartnerRef, {
            farmId,
            name: partnerForm.name,
            investmentAmount: pAmt,
            profitSharePercentage: pShare,
            phone: partnerForm.phone,
            joiningDateBS: partnerForm.joiningDateBS,
            dividendPayable: pDiv,
            email: partnerForm.email || '',
            address: partnerForm.address || '',
            photoUrl: partnerForm.photoUrl || '',
          });

          if (pAmt > 0) {
            const contribRef = doc(collection(db, 'partnerContributions'));
            const txRef = doc(collection(db, 'transactions'));

            transaction.set(contribRef, {
              farmId,
              partnerId: newPartnerRef.id,
              partnerName: partnerForm.name,
              amount: pAmt,
              dateBS: partnerForm.joiningDateBS,
              targetAccountId: partnerForm.accountId || '',
              paymentMethod: partnerForm.paymentMethod,
              notes: `Initial Capital Investment by ${partnerForm.name}`,
              transactionId: txRef.id,
              createdAt: now,
            });

            transaction.set(txRef, {
              farmId,
              type: 'CAPITAL_INFLOW',
              amount: pAmt,
              category: 'Partner Capital',
              partyId: newPartnerRef.id,
              accountId: partnerForm.accountId || '',
              paymentMethod: partnerForm.paymentMethod,
              dateBS: partnerForm.joiningDateBS,
              notes: `Capital Investment by ${partnerForm.name}`,
              contributionId: contribRef.id,
              createdAt: now,
            });

            if (accRef && accSnap && accSnap.exists()) {
              const curBal = Number(accSnap.data().currentBalance) || 0;
              transaction.update(accRef, { currentBalance: curBal + pAmt });
            }
          }
        });
      }

      setIsPartnerModalOpen(false);
      setPartnerForm(initialPartner);
      setEditingId(null);
    } catch (err) {
      console.error(err);
      setIsPartnerModalOpen(false);
    }
  };

  const handleDeleteParty = async (id: string) => {
    if (window.confirm(t.deleteConfirmation)) await deleteDoc(doc(db, 'parties', id));
  };
  const handleDeletePartner = async (id: string) => {
    if (window.confirm(t.deleteConfirmation)) await deleteDoc(doc(db, 'partners', id));
  };

  const openEditParty = (party: Party) => {
    setEditingId(party.id);
    setPartySaveError(null);
    const pType = (party.type as 'BUYER' | 'SUPPLIER') || 'BUYER';
    setPartyForm({
      partyCode: party.partyCode || generateNextPartyCode(parties, pType),
      name: party.name || '',
      type: pType,
      phone: party.phone || '',
      address: party.address || '',
      panVat: party.panVat || '',
      initialBalanceDateBS: party.initialBalanceDateBS || new NepaliDate().format('YYYY MMMM DD'),
    });
    setIsPartyModalOpen(true);
  };

  const openEditPartner = (partner: Partner) => {
    setEditingId(partner.id);
    setPartnerForm({ 
      name: partner.name || '', 
      investmentAmount: partner.investmentAmount || 0, 
      profitSharePercentage: partner.profitSharePercentage || 0, 
      phone: partner.phone || '', 
      joiningDateBS: partner.joiningDateBS || '', 
      dividendPayable: partner.dividendPayable || 0,
      accountId: '', 
      paymentMethod: 'CASH',
      email: partner.email || '',
      address: partner.address || '',
      photoUrl: partner.photoUrl || ''
    });
    setIsPartnerModalOpen(true);
  };

  return (
    <div className="space-y-6 pb-20">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <h1 className="text-2xl font-bold text-stone-800">{t.parties}</h1>
      </div>

      {/* Financial Summary Overview Header */}
      <FinancialSummaryHeader 
        onSelectReceivables={() => setActiveTab('BUYERS')}
        onSelectPayables={() => setActiveTab('SUPPLIERS')}
      />

      <div className="flex flex-wrap border-b border-stone-200 gap-4 sm:gap-6">
        <button
          onClick={() => setActiveTab('BUYERS')}
          className={`pb-3 text-sm font-semibold transition-colors border-b-2 flex items-center space-x-2 ${
            activeTab === 'BUYERS' ? 'border-green-600 text-green-700' : 'border-transparent text-stone-500 hover:text-stone-700'
          }`}
        >
          <Users size={18} />
          <span>{t.buyers}</span>
          <span className={`px-2 py-0.5 text-xs rounded-full font-bold ${
            activeTab === 'BUYERS' ? 'bg-green-100 text-green-800' : 'bg-stone-100 text-stone-600'
          }`}>
            {buyersCount}
          </span>
        </button>
        <button
          onClick={() => setActiveTab('SUPPLIERS')}
          className={`pb-3 text-sm font-semibold transition-colors border-b-2 flex items-center space-x-2 ${
            activeTab === 'SUPPLIERS' ? 'border-rose-600 text-rose-700' : 'border-transparent text-stone-500 hover:text-stone-700'
          }`}
        >
          <Users size={18} />
          <span>{t.suppliers}</span>
          <span className={`px-2 py-0.5 text-xs rounded-full font-bold ${
            activeTab === 'SUPPLIERS' ? 'bg-rose-100 text-rose-800' : 'bg-stone-100 text-stone-600'
          }`}>
            {suppliersCount}
          </span>
        </button>
        <button
          onClick={() => setActiveTab('PARTNERS')}
          className={`pb-3 text-sm font-semibold transition-colors border-b-2 flex items-center space-x-2 ${
            activeTab === 'PARTNERS' ? 'border-blue-600 text-blue-700' : 'border-transparent text-stone-500 hover:text-stone-700'
          }`}
        >
          <Briefcase size={18} />
          <span>{t.partners}</span>
          <span className={`px-2 py-0.5 text-xs rounded-full font-bold ${
            activeTab === 'PARTNERS' ? 'bg-blue-100 text-blue-800' : 'bg-stone-100 text-stone-600'
          }`}>
            {partners.length}
          </span>
        </button>
      </div>

      {(activeTab === 'BUYERS' || activeTab === 'SUPPLIERS') && (
        <div className="space-y-6 animate-in fade-in duration-300">

          <div className="flex flex-col sm:flex-row justify-between items-center gap-4 bg-white p-4 rounded-2xl border border-stone-200 shadow-sm">
            <div className="flex w-full sm:w-auto items-center space-x-4">
              <div className="relative w-full sm:w-72">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" size={18} />
                <input 
                  type="text" 
                  placeholder={language === 'ne' ? 'ID, नाम, फोन वा ठेगानाबाट खोज्नुहोस्...' : 'Search ID, name, phone or address...'} 
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  className="w-full pl-10 pr-4 py-2 border border-stone-200 rounded-xl focus:outline-none focus:border-green-500 focus:ring-1 focus:ring-green-500"
                />
              </div>
            </div>
            <button
              onClick={() => {
                const targetType: 'BUYER' | 'SUPPLIER' = activeTab === 'BUYERS' ? 'BUYER' : 'SUPPLIER';
                setPartyForm({
                  ...initialParty,
                  type: targetType,
                  partyCode: generateNextPartyCode(parties, targetType),
                  initialBalanceDateBS: new NepaliDate().format('YYYY MMMM DD'),
                });
                setEditingId(null);
                setPartySaveError(null);
                setIsPartyModalOpen(true);
              }}
              className={`w-full sm:w-auto flex items-center justify-center space-x-2 px-5 py-2.5 text-white font-medium rounded-xl transition-colors ${
                activeTab === 'BUYERS' ? 'bg-green-600 hover:bg-green-700' : 'bg-rose-600 hover:bg-rose-700'
              }`}
            >
              <Plus size={18} />
              <span>
                {activeTab === 'BUYERS'
                  ? (language === 'ne' ? 'क्रेता (ग्राहक) थप्नुहोस्' : 'Add Buyer')
                  : (language === 'ne' ? 'आपूर्तिकर्ता थप्नुहोस्' : 'Add Supplier')}
              </span>
            </button>
          </div>

          <div className="bg-white rounded-2xl border border-stone-200 shadow-sm overflow-hidden">
            {/* ANDROID / MOBILE CARD LIST (zero horizontal scroll, nothing hidden) */}
            <div className="sm:hidden divide-y divide-stone-100">
              {filteredParties.length === 0 ? (
                <div className="px-4 py-10 text-center text-stone-500 text-sm">
                  {t.noData}
                </div>
              ) : (
                filteredParties.map((party) => {
                  const pBal = Number(party.pendingBalance) || 0;
                  const advBal = Number(party.advanceBalance) || 0;
                  return (
                    <div key={party.id} className="p-3.5 space-y-2.5">
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <span
                            className={`w-9 h-9 rounded-full inline-flex items-center justify-center font-bold text-sm shrink-0 mt-0.5 ${
                              party.type === 'BUYER'
                                ? 'bg-green-100 text-green-700'
                                : 'bg-red-100 text-red-700'
                            }`}
                          >
                            {(party.name || '?').charAt(0)}
                          </span>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`font-mono text-[10px] font-bold px-1.5 py-0.5 rounded border ${
                                  party.type === 'BUYER'
                                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                    : 'bg-rose-50 text-rose-800 border-rose-200'
                                }`}
                              >
                                {party.partyCode || '—'}
                              </span>
                              {party.initialBalanceDateBS && (
                                <span className="text-[11px] text-stone-500 tabular-nums">
                                  {formatDate(party.initialBalanceDateBS)}
                                </span>
                              )}
                            </div>
                            <div className="font-bold text-stone-900 text-sm mt-0.5 leading-snug break-words">
                              {party.name}
                            </div>
                            <div className="text-xs text-stone-500 mt-0.5 space-x-2">
                              {party.phone && (
                                <a href={`tel:${party.phone}`} className="text-blue-700 underline underline-offset-2 tabular-nums">
                                  {party.phone}
                                </a>
                              )}
                              {party.address && <span>{party.address}</span>}
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {party.type === 'BUYER' ? (
                          pBal > 0 ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 tabular-nums">
                              <ArrowDownLeft size={13} className="stroke-[2.5]" />
                              <span>{language === 'ne' ? 'लिन बाँकी' : "You'll Get"}: {formatCurrency(pBal)}</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-stone-100 text-stone-600 border border-stone-200">
                              <CheckCircle2 size={13} />
                              <span>{t.settled || (language === 'ne' ? 'हिसाब चुक्ता' : 'Settled')}</span>
                            </span>
                          )
                        ) : (
                          <>
                            {pBal > 0 && (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-rose-50 text-rose-800 border border-rose-200 tabular-nums">
                                <ArrowUpRight size={13} className="stroke-[2.5]" />
                                <span>{language === 'ne' ? 'दिन बाँकी' : "You'll Give"}: {formatCurrency(pBal)}</span>
                              </span>
                            )}
                            {advBal > 0 && (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-sky-50 text-sky-800 border border-sky-200 tabular-nums">
                                <ArrowDownLeft size={13} className="stroke-[2.5]" />
                                <span>{language === 'ne' ? 'फिर्ता लिन बाँकी' : 'Refund Due'}: {formatCurrency(advBal)}</span>
                              </span>
                            )}
                            {pBal <= 0 && advBal <= 0 && (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-stone-100 text-stone-600 border border-stone-200">
                                <CheckCircle2 size={13} />
                                <span>{t.settled || (language === 'ne' ? 'हिसाब चुक्ता' : 'Settled')}</span>
                              </span>
                            )}
                          </>
                        )}
                      </div>

                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setSelectedPartyIdForKhata(party.id)}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 text-xs font-bold text-blue-700 bg-blue-50 active:bg-blue-100 border border-blue-200 px-3 py-2.5 rounded-xl transition-colors"
                        >
                          <BookOpen size={15} />
                          <span>{t.viewKhata}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditParty(party)}
                          className="p-2.5 rounded-xl text-stone-600 bg-stone-100 active:bg-blue-50 active:text-blue-600 transition-colors"
                          title={t.edit || 'Edit'}
                        >
                          <Edit2 size={16} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteParty(party.id)}
                          className="p-2.5 rounded-xl text-stone-600 bg-stone-100 active:bg-rose-50 active:text-rose-600 transition-colors"
                          title={t.delete || 'Delete'}
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="hidden sm:block px-4 py-2 bg-stone-50/70 border-b border-stone-200 text-[11px] text-stone-500">
              {language === 'ne'
                ? 'कुनै पनि लाइनमा डबल क्लिक गरी खाता (Khata) र कारोबार इतिहास हेर्नुहोस्।'
                : 'Tip: Double-click any row to open Khata & transaction history.'}
            </div>
            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-sm [&_th]:border [&_th]:border-stone-200 [&_td]:border [&_td]:border-stone-200">
                <thead>
                  <tr className="bg-stone-50 border-b border-stone-200 text-stone-600 font-semibold">
                    <th className="px-2.5 py-2.5 w-px whitespace-nowrap text-center">
                      {language === 'ne' ? 'क्र.स.' : 'S.N.'}
                    </th>
                    <th className="px-2.5 py-2.5 w-px whitespace-nowrap text-center">
                      ID
                    </th>
                    <th
                      onClick={() => setPartySortDir((d) => (d === 'DESC' ? 'ASC' : 'DESC'))}
                      className="px-3 py-2.5 w-px whitespace-nowrap cursor-pointer select-none hover:bg-stone-100 transition-colors"
                      title={
                        language === 'ne'
                          ? 'मिति अनुसार क्रमबद्ध गर्न क्लिक गर्नुहोस्'
                          : 'Click to toggle date sort order'
                      }
                    >
                      <span className="inline-flex items-center gap-1">
                        <span>{t.dateBS || (language === 'ne' ? 'मिति (B.S.)' : 'Date (B.S.)')}</span>
                        {partySortDir === 'DESC' ? (
                          <ArrowDown size={13} className="text-emerald-600" />
                        ) : (
                          <ArrowUp size={13} className="text-blue-600" />
                        )}
                      </span>
                    </th>
                    <th className="px-3 py-2.5 whitespace-nowrap">
                      {language === 'ne' ? 'नाम' : 'Name'}
                    </th>
                    <th className="px-3 py-2.5 whitespace-nowrap">
                      {t.phone}
                    </th>
                    <th className="px-3 py-2.5 whitespace-nowrap">
                      {t.address}
                    </th>
                    <th className="px-3 py-2.5 whitespace-nowrap text-right">
                      {language === 'ne' ? 'खाता स्थिति' : 'Balance Status'}
                    </th>
                    <th className="px-2.5 py-2.5 w-px whitespace-nowrap text-center">
                      {language === 'ne' ? 'कार्यहरू' : 'Actions'}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredParties.map((party, idx) => (
                    <tr
                      key={party.id}
                      onDoubleClick={(e) => {
                        if ((e.target as HTMLElement).closest('button')) return;
                        setSelectedPartyIdForKhata(party.id);
                      }}
                      className="hover:bg-stone-50/80 transition-colors cursor-pointer"
                    >
                      <td className="px-2.5 py-2.5 w-px whitespace-nowrap text-center text-stone-600 tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="px-2.5 py-2.5 w-px whitespace-nowrap text-center">
                        <span
                          className={`inline-block font-mono text-[11px] font-bold px-2 py-0.5 rounded-md border ${
                            party.type === 'BUYER'
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : 'bg-rose-50 text-rose-800 border-rose-200'
                          }`}
                        >
                          {party.partyCode || '—'}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 w-px whitespace-nowrap text-stone-600 tabular-nums">
                        {party.initialBalanceDateBS ? formatDate(party.initialBalanceDateBS) : <span className="text-stone-400">-</span>}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <div className="inline-flex items-center gap-2.5">
                          <span
                            className={`w-8 h-8 rounded-full inline-flex items-center justify-center font-bold text-xs shrink-0 ${
                              party.type === 'BUYER' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'
                            }`}
                          >
                            {(party.name || '?').charAt(0)}
                          </span>
                          <div>
                            <div className="font-semibold text-stone-900">{party.name}</div>
                            {party.panVat && (
                              <div className="text-[10px] text-stone-500">PAN: {party.panVat}</div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap text-stone-700 tabular-nums">
                        {party.phone || <span className="text-stone-400">-</span>}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap text-stone-700">
                        {party.address || <span className="text-stone-400">-</span>}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap text-right tabular-nums">
                        {(() => {
                          const pBal = Number(party.pendingBalance) || 0;
                          if (party.type === 'BUYER') {
                            if (pBal > 0) {
                              return (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                                  <ArrowDownLeft size={13} className="stroke-[2.5]" />
                                  <span>{language === 'ne' ? 'लिन बाँकी' : "You'll Get"}: {formatCurrency(pBal)}</span>
                                </span>
                              );
                            }
                            return (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-stone-100 text-stone-600 border border-stone-200">
                                <CheckCircle2 size={13} />
                                <span>{t.settled || (language === 'ne' ? 'हिसाब चुक्ता' : 'Settled')}</span>
                              </span>
                            );
                          }
                          const advBal = Number(party.advanceBalance) || 0;
                          if (pBal > 0 && advBal > 0) {
                            return (
                              <div className="inline-flex flex-col items-end gap-1">
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-[11px] font-bold bg-rose-50 text-rose-800 border border-rose-200">
                                  <ArrowUpRight size={12} className="stroke-[2.5]" />
                                  <span>{language === 'ne' ? 'दिन बाँकी' : "You'll Give"}: {formatCurrency(pBal)}</span>
                                </span>
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-[11px] font-bold bg-sky-50 text-sky-800 border border-sky-200">
                                  <ArrowDownLeft size={12} className="stroke-[2.5]" />
                                  <span>{language === 'ne' ? 'फिर्ता लिन बाँकी' : 'Advance / Refund'}: {formatCurrency(advBal)}</span>
                                </span>
                              </div>
                            );
                          }
                          if (pBal > 0) {
                            return (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-rose-50 text-rose-800 border border-rose-200">
                                <ArrowUpRight size={13} className="stroke-[2.5]" />
                                <span>{language === 'ne' ? 'दिन बाँकी' : "You'll Give"}: {formatCurrency(pBal)}</span>
                              </span>
                            );
                          }
                          if (advBal > 0) {
                            return (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-sky-50 text-sky-800 border border-sky-200">
                                <ArrowDownLeft size={13} className="stroke-[2.5]" />
                                <span>{language === 'ne' ? 'फिर्ता लिन बाँकी / पेश्की' : 'Advance / Refund Due'}: {formatCurrency(advBal)}</span>
                              </span>
                            );
                          }
                          return (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-stone-100 text-stone-600 border border-stone-200">
                              <CheckCircle2 size={13} />
                              <span>{t.settled || (language === 'ne' ? 'हिसाब चुक्ता' : 'Settled')}</span>
                            </span>
                          );
                        })()}
                      </td>
                      <td className="px-2.5 py-2.5 w-px whitespace-nowrap text-center">
                        <div className="inline-flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={() => setSelectedPartyIdForKhata(party.id)}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200/80 px-2.5 py-1 rounded-lg transition-colors"
                            title={t.viewKhata}
                          >
                            <BookOpen size={13} />
                            <span>{t.viewKhata}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditParty(party)}
                            className="p-1.5 rounded-lg text-stone-500 hover:text-blue-600 hover:bg-blue-50 transition-colors"
                            title={t.edit || 'Edit'}
                          >
                            <Edit2 size={15} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteParty(party.id)}
                            className="p-1.5 rounded-lg text-stone-500 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                            title={t.delete || 'Delete'}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {filteredParties.length === 0 && (
                    <tr>
                      <td colSpan={8} className="px-4 py-10 text-center text-stone-500">
                        {t.noData}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'PARTNERS' && (
        <div className="space-y-6 animate-in fade-in duration-300">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-gradient-to-br from-blue-900 to-blue-800 p-6 rounded-2xl shadow-sm text-white flex flex-col justify-between">
              <div className="flex justify-between items-start mb-4">
                <span className="text-blue-200 font-medium">{t.totalCapital}</span>
                <div className="w-10 h-10 rounded-full bg-white/10 flex items-center justify-center"><Briefcase size={20} /></div>
              </div>
              <div>
                <div className="text-3xl font-bold">{formatCurrency(totalCapital)}</div>
                <p className="text-sm text-blue-200 mt-2">{t.activePartners}: {partners.length}</p>
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <button onClick={() => { setPartnerForm(initialPartner); setEditingId(null); setIsPartnerModalOpen(true); }} className="flex items-center justify-center space-x-2 px-5 py-2.5 bg-blue-600 text-white font-medium rounded-xl hover:bg-blue-700 transition-colors">
              <Plus size={18} />
              <span>{t.addPartner}</span>
            </button>
          </div>

          <div className="bg-white rounded-2xl border border-stone-200 shadow-sm overflow-hidden">
            {/* ANDROID / MOBILE PARTNER CARD LIST */}
            <div className="sm:hidden divide-y divide-stone-100">
              {partners.length === 0 ? (
                <div className="px-4 py-10 text-center text-stone-500 text-sm">
                  {t.noData}
                </div>
              ) : (
                partners.map((partner) => (
                  <div key={partner.id} className="p-3.5 space-y-2.5">
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {partner.photoUrl ? (
                          <img
                            src={partner.photoUrl}
                            alt={partner.name}
                            className="w-9 h-9 rounded-full object-cover border border-stone-200 shrink-0"
                          />
                        ) : (
                          <span className="w-9 h-9 rounded-full bg-blue-50 text-blue-700 inline-flex items-center justify-center font-bold text-sm shrink-0">
                            {partner.name.charAt(0)}
                          </span>
                        )}
                        <div className="min-w-0">
                          <div className="font-bold text-stone-900 text-sm truncate">{partner.name}</div>
                          <div className="text-xs text-stone-500 flex flex-wrap gap-x-2">
                            {partner.phone && <span>{partner.phone}</span>}
                            {partner.joiningDateBS && <span>{formatDate(partner.joiningDateBS)}</span>}
                          </div>
                        </div>
                      </div>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-blue-50 text-blue-700 font-bold text-xs shrink-0 tabular-nums">
                        <TrendingUp size={12} />
                        {partner.profitSharePercentage}%
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div className="p-2 rounded-lg bg-stone-50 border border-stone-100">
                        <div className="text-[10px] text-stone-500">{t.investmentAmount}</div>
                        <div className="font-bold text-stone-900 tabular-nums">{formatCurrency(partner.investmentAmount)}</div>
                      </div>
                      <div className="p-2 rounded-lg bg-orange-50/70 border border-orange-100">
                        <div className="text-[10px] text-orange-700">{t.dividendPayable}</div>
                        <div className="font-bold text-orange-700 tabular-nums">{formatCurrency(partner.dividendPayable)}</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedPartnerForContrib(partner)}
                        className="flex-1 inline-flex items-center justify-center gap-1 text-xs font-bold text-blue-700 bg-blue-50 border border-blue-200 px-2.5 py-2 rounded-xl"
                      >
                        <Plus size={14} />
                        <span>{t.addContribution || 'Add'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedPartnerForLedger(partner)}
                        className="flex-1 inline-flex items-center justify-center gap-1 text-xs font-bold text-stone-700 bg-stone-100 border border-stone-200 px-2.5 py-2 rounded-xl"
                      >
                        <BookOpen size={14} />
                        <span>{t.viewLedger || 'Ledger'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditPartner(partner)}
                        className="p-2 rounded-xl text-stone-600 bg-stone-100"
                      >
                        <Edit2 size={15} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeletePartner(partner.id)}
                        className="p-2 rounded-xl text-stone-600 bg-stone-100"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-sm [&_th]:border [&_th]:border-stone-200 [&_td]:border [&_td]:border-stone-200">
                <thead>
                  <tr className="bg-stone-50 border-b border-stone-200 text-stone-600 font-semibold">
                    <th className="px-2.5 py-2.5 w-px whitespace-nowrap text-center">
                      {language === 'ne' ? 'क्र.स.' : 'S.N.'}
                    </th>
                    <th className="px-3 py-2.5 whitespace-nowrap">
                      {language === 'ne' ? 'नाम' : 'Name'}
                    </th>
                    <th className="px-3 py-2.5 whitespace-nowrap">
                      {t.phone}
                    </th>
                    <th className="px-3 py-2.5 whitespace-nowrap">
                      {t.address}
                    </th>
                    <th className="px-3 py-2.5 whitespace-nowrap">
                      {t.joiningDate}
                    </th>
                    <th className="px-3 py-2.5 whitespace-nowrap text-right">
                      {t.investmentAmount}
                    </th>
                    <th className="px-3 py-2.5 whitespace-nowrap text-right">
                      {t.profitShare}
                    </th>
                    <th className="px-3 py-2.5 whitespace-nowrap text-right">
                      {t.dividendPayable}
                    </th>
                    <th className="px-2.5 py-2.5 w-px whitespace-nowrap text-center">
                      {language === 'ne' ? 'कार्यहरू' : 'Actions'}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {partners.map((partner, idx) => (
                    <tr key={partner.id} className="hover:bg-stone-50/70 transition-colors">
                      <td className="px-2.5 py-2 w-px whitespace-nowrap text-center text-stone-600 tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          {partner.photoUrl ? (
                            <img
                              src={partner.photoUrl}
                              alt={partner.name}
                              className="w-7 h-7 rounded-full object-cover border border-stone-200 shrink-0"
                            />
                          ) : (
                            <span className="w-7 h-7 rounded-full bg-blue-50 text-blue-700 inline-flex items-center justify-center font-bold text-xs shrink-0">
                              {partner.name.charAt(0)}
                            </span>
                          )}
                          <span className="font-semibold text-stone-900">{partner.name}</span>
                        </div>
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap text-stone-700 tabular-nums">
                        {partner.phone || <span className="text-stone-400">-</span>}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap text-stone-700">
                        {partner.address || <span className="text-stone-400">-</span>}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap text-stone-600 tabular-nums">
                        {partner.joiningDateBS ? formatDate(partner.joiningDateBS) : <span className="text-stone-400">-</span>}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap text-right font-semibold text-stone-900 tabular-nums">
                        {formatCurrency(partner.investmentAmount)}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap text-right font-semibold text-blue-600 tabular-nums">
                        <span className="inline-flex items-center gap-1 justify-end">
                          <TrendingUp size={13} />
                          <span>{partner.profitSharePercentage}%</span>
                        </span>
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap text-right font-semibold text-orange-600 tabular-nums">
                        {formatCurrency(partner.dividendPayable)}
                      </td>
                      <td className="px-2.5 py-2 w-px whitespace-nowrap text-center">
                        <div className="inline-flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={() => setSelectedPartnerForContrib(partner)}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200/80 px-2.5 py-1 rounded-lg transition-colors"
                            title={t.addContribution || 'Add Contribution'}
                          >
                            <Plus size={13} />
                            <span>{t.addContribution || 'Add Contribution'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setSelectedPartnerForLedger(partner)}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-stone-700 bg-stone-100 hover:bg-stone-200 border border-stone-200 px-2.5 py-1 rounded-lg transition-colors"
                            title={t.viewLedger || 'View Ledger'}
                          >
                            <BookOpen size={13} />
                            <span>{t.viewLedger || 'View Ledger'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditPartner(partner)}
                            className="p-1.5 rounded-lg text-stone-500 hover:text-blue-600 hover:bg-blue-50 transition-colors"
                            title={t.edit || 'Edit'}
                          >
                            <Edit2 size={15} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeletePartner(partner.id)}
                            className="p-1.5 rounded-lg text-stone-500 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                            title={t.delete || 'Delete'}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {partners.length === 0 && (
                    <tr>
                      <td colSpan={9} className="px-4 py-10 text-center text-stone-500">
                        {t.noData}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Modals */}
      {isPartyModalOpen && (
        <div className="fixed inset-0 bg-stone-900/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-2 sm:p-4 z-50">
          <div className="bg-white rounded-2xl w-full max-w-md max-h-[92dvh] flex flex-col shadow-xl overflow-hidden">
            <div className="flex justify-between items-center px-5 py-4 border-b border-stone-100 shrink-0">
              <div>
                <h2 className="text-lg font-bold text-stone-800">
                  {editingId
                    ? partyForm.type === 'BUYER'
                      ? language === 'ne'
                        ? 'क्रेता (ग्राहक) प्रोफाइल सच्याउनुहोस्'
                        : 'Edit Buyer Profile'
                      : language === 'ne'
                      ? 'आपूर्तिकर्ता प्रोफाइल सच्याउनुहोस्'
                      : 'Edit Supplier Profile'
                    : partyForm.type === 'BUYER'
                    ? language === 'ne'
                      ? 'नयाँ क्रेता (ग्राहक) प्रोफाइल'
                      : 'New Buyer Profile'
                    : language === 'ne'
                    ? 'नयाँ आपूर्तिकर्ता प्रोफाइल'
                    : 'New Supplier Profile'}
                </h2>
                <p className="text-[11px] text-stone-500 mt-0.5">
                  {language === 'ne'
                    ? 'कारोबार र उधारो हिसाब बिक्री/खरिद तथा खाताबाट स्वतः व्यवस्थित हुनेछ।'
                    : 'Transactions & credit balances are tracked automatically via sales, purchases & Khata.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsPartyModalOpen(false)}
                className="text-stone-400 hover:text-stone-600 p-1.5 rounded-lg hover:bg-stone-100"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSaveParty} className="flex flex-col flex-1 min-h-0">
              <div className="flex-1 overflow-y-auto p-5 space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-stone-600 mb-1.5">{t.type}</label>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() =>
                        setPartyForm((prev) => ({
                          ...prev,
                          type: 'BUYER',
                          partyCode: editingId
                            ? prev.partyCode
                            : generateNextPartyCode(parties, 'BUYER'),
                        }))
                      }
                      className={`py-2 rounded-xl font-semibold border transition-colors text-sm ${
                        partyForm.type === 'BUYER'
                          ? 'bg-green-50 border-green-300 text-green-700'
                          : 'bg-white border-stone-200 text-stone-600 hover:bg-stone-50'
                      }`}
                    >
                      {t.buyers}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setPartyForm((prev) => ({
                          ...prev,
                          type: 'SUPPLIER',
                          partyCode: editingId
                            ? prev.partyCode
                            : generateNextPartyCode(parties, 'SUPPLIER'),
                        }))
                      }
                      className={`py-2 rounded-xl font-semibold border transition-colors text-sm ${
                        partyForm.type === 'SUPPLIER'
                          ? 'bg-rose-50 border-rose-300 text-rose-700'
                          : 'bg-white border-stone-200 text-stone-600 hover:bg-stone-50'
                      }`}
                    >
                      {t.suppliers}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-stone-600 mb-1">
                      {language === 'ne' ? 'Unique ID' : 'Unique ID'} *
                    </label>
                    <input
                      type="text"
                      required
                      value={partyForm.partyCode}
                      onChange={(e) => setPartyForm({ ...partyForm, partyCode: e.target.value.toUpperCase() })}
                      placeholder={partyForm.type === 'BUYER' ? 'CUS-001' : 'SUP-001'}
                      className="w-full px-3 py-2.5 border border-stone-200 bg-stone-50 rounded-xl font-mono font-bold text-stone-800 focus:outline-none focus:ring-2 focus:ring-green-500/20 focus:border-green-500 text-sm"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-stone-600 mb-1">
                      {language === 'ne' ? 'पूरा नाम / फर्मको नाम' : 'Full Name / Business Name'} *
                    </label>
                    <input
                      type="text"
                      required
                      value={partyForm.name}
                      onChange={(e) => setPartyForm({ ...partyForm, name: e.target.value })}
                      placeholder={
                        partyForm.type === 'BUYER'
                          ? language === 'ne'
                            ? 'जस्तै: राम बहादुर श्रेष्ठ'
                            : 'e.g., Ram Bahadur Shrestha'
                          : language === 'ne'
                          ? 'जस्तै: कंकालिनी भेट सप्लायर्स'
                          : 'e.g., Kankalini Vet Suppliers'
                      }
                      className="w-full px-3.5 py-2.5 border border-stone-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-green-500/20 focus:border-green-500 text-sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-stone-600 mb-1">{t.phone}</label>
                    <input
                      type="text"
                      value={partyForm.phone}
                      onChange={(e) => setPartyForm({ ...partyForm, phone: e.target.value })}
                      placeholder={language === 'ne' ? '९८XXXXXXXX (ऐच्छिक)' : 'Optional'}
                      className="w-full px-3.5 py-2.5 border border-stone-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-green-500/20 focus:border-green-500 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-stone-600 mb-1">
                      {language === 'ne' ? 'दर्ता मिति (B.S.)' : 'Date (B.S.)'}
                    </label>
                    <NepaliDatePicker
                      value={partyForm.initialBalanceDateBS}
                      onChange={(val) => setPartyForm((prev) => ({ ...prev, initialBalanceDateBS: val }))}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-stone-600 mb-1">{t.address}</label>
                    <input
                      type="text"
                      value={partyForm.address}
                      onChange={(e) => setPartyForm({ ...partyForm, address: e.target.value })}
                      placeholder={language === 'ne' ? 'जस्तै: विराटनगर-५, मोरङ' : 'e.g., Biratnagar-5, Morang'}
                      className="w-full px-3.5 py-2.5 border border-stone-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-green-500/20 focus:border-green-500 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-stone-600 mb-1">
                      {language === 'ne' ? 'PAN / VAT नं. (ऐच्छिक)' : 'PAN / VAT No. (Optional)'}
                    </label>
                    <input
                      type="text"
                      value={partyForm.panVat}
                      onChange={(e) => setPartyForm({ ...partyForm, panVat: e.target.value })}
                      placeholder={language === 'ne' ? 'ऐच्छिक' : 'Optional'}
                      className="w-full px-3.5 py-2.5 border border-stone-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-green-500/20 focus:border-green-500 text-sm"
                    />
                  </div>
                </div>

                {partySaveError && (
                  <div className="p-2.5 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl">
                    {partySaveError}
                  </div>
                )}
              </div>

              <div className="shrink-0 px-5 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] sm:pb-3.5 border-t border-stone-200 bg-stone-50 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsPartyModalOpen(false)}
                  className="px-4 py-2 text-stone-700 bg-white border border-stone-200 font-medium hover:bg-stone-100 rounded-xl text-sm"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  disabled={isSavingParty}
                  className={`flex items-center space-x-2 px-5 py-2 text-white font-semibold rounded-xl text-sm shadow-xs disabled:opacity-50 ${
                    partyForm.type === 'BUYER'
                      ? 'bg-green-600 hover:bg-green-700'
                      : 'bg-rose-600 hover:bg-rose-700'
                  }`}
                >
                  {isSavingParty ? <Loader2 size={17} className="animate-spin" /> : <Save size={17} />}
                  <span>
                    {isSavingParty
                      ? t.saving || 'Saving...'
                      : editingId
                      ? language === 'ne'
                        ? 'प्रोफाइल अपडेट गर्नुहोस्'
                        : 'Update Profile'
                      : language === 'ne'
                      ? 'प्रोफाइल सेभ गर्नुहोस्'
                      : 'Save Profile'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {isPartnerModalOpen && (
        <ErrorBoundary fallback={
          <div className="fixed inset-0 bg-stone-900/50 flex items-center justify-center p-4 z-50 overflow-y-auto">
            <div className="bg-white rounded-2xl w-full max-w-md p-6 m-auto">
              <h2 className="text-xl font-bold text-red-600 mb-2">Render Error</h2>
              <p className="text-stone-600 mb-4">Something went wrong while loading the partner profile.</p>
              <button onClick={() => setIsPartnerModalOpen(false)} className="px-4 py-2 bg-stone-100 rounded-lg">Close</button>
            </div>
          </div>
        }>
          <div className="fixed inset-0 bg-stone-900/50 flex items-center justify-center p-4 z-50 overflow-y-auto">
            <div className="bg-white rounded-2xl w-full max-w-md overflow-hidden shadow-xl m-auto my-8">
               <div className="flex justify-between items-center p-6 border-b border-stone-100">
                <h2 className="text-xl font-bold text-stone-800">{editingId ? t.edit : t.addPartner}</h2>
                <button onClick={() => setIsPartnerModalOpen(false)} className="text-stone-400 hover:text-stone-600 p-1"><X size={20} /></button>
              </div>
            <form onSubmit={handleSavePartner} className="p-6 space-y-4">
              <div className="flex items-center space-x-6 pb-2">
                <div className="w-20 h-20 rounded-full bg-stone-100 border-2 border-dashed border-stone-300 flex items-center justify-center overflow-hidden relative shrink-0">
                  {partnerForm.photoUrl ? (
                    <img src={partnerForm.photoUrl} alt="Photo" className="w-full h-full object-cover" />
                  ) : (
                    <Users size={24} className="text-stone-400" />
                  )}
                  {isUploadingPhoto && (
                    <div className="absolute inset-0 bg-white/80 flex items-center justify-center">
                      <Loader2 size={20} className="animate-spin text-blue-600" />
                    </div>
                  )}
                </div>
                <div className="space-y-2">
                  <input type="file" accept="image/*" className="hidden" ref={photoInputRef} onChange={handlePhotoUpload} />
                  <button type="button" onClick={() => photoInputRef.current?.click()} className="px-4 py-2 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-lg text-sm font-medium transition-colors flex items-center space-x-2">
                    <Upload size={16} /><span>Upload Photo</span>
                  </button>
                  {partnerForm.photoUrl && (
                    <button type="button" onClick={() => setPartnerForm({...partnerForm, photoUrl: ""})} className="text-xs text-red-600 font-medium">Remove Photo</button>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-stone-700 mb-1">{t.name}</label>
                <input type="text" required value={partnerForm.name} onChange={e => setPartnerForm({...partnerForm, name: e.target.value})} className="w-full px-4 py-2 border border-stone-200 rounded-xl focus:ring-2 focus:ring-blue-500" />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-stone-700 mb-1">Email Address</label>
                  <input type="email" value={partnerForm.email} onChange={e => setPartnerForm({...partnerForm, email: e.target.value})} className="w-full px-4 py-2 border border-stone-200 rounded-xl focus:ring-2 focus:ring-blue-500" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-stone-700 mb-1">Address</label>
                  <input type="text" value={partnerForm.address} onChange={e => setPartnerForm({...partnerForm, address: e.target.value})} className="w-full px-4 py-2 border border-stone-200 rounded-xl focus:ring-2 focus:ring-blue-500" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-stone-700 mb-1">{t.investmentAmount}</label>
                  <input type="number" required value={partnerForm.investmentAmount} onChange={e => setPartnerForm({...partnerForm, investmentAmount: Number(e.target.value)})} className="w-full px-4 py-2 border border-stone-200 rounded-xl focus:ring-2 focus:ring-blue-500" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-stone-700 mb-1">{t.profitShare}</label>
                  <input type="number" required value={partnerForm.profitSharePercentage} onChange={e => setPartnerForm({...partnerForm, profitSharePercentage: Number(e.target.value)})} className="w-full px-4 py-2 border border-stone-200 rounded-xl focus:ring-2 focus:ring-blue-500" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-stone-700 mb-1">{t.phone}</label>
                  <input type="text" required value={partnerForm.phone} onChange={e => setPartnerForm({...partnerForm, phone: e.target.value})} className="w-full px-4 py-2 border border-stone-200 rounded-xl focus:ring-2 focus:ring-blue-500" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-stone-700 mb-1">{t.joiningDate}</label>
                  <input type="text" required value={partnerForm.joiningDateBS} onChange={e => setPartnerForm({...partnerForm, joiningDateBS: e.target.value})} className="w-full px-4 py-2 border border-stone-200 rounded-xl focus:ring-2 focus:ring-blue-500" />
                </div>
              </div>

              {!editingId && (
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-stone-700 mb-1">{t.paymentMethod}</label>
                    <select 
                      value={partnerForm.paymentMethod}
                      onChange={e => setPartnerForm({...partnerForm, paymentMethod: e.target.value})}
                      className="w-full px-4 py-2 bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      <option value="CASH">{t.cash}</option>
                      <option value="BANK">{t.bankTransfer}</option>
                      <option value="WALLET">{t.digitalWallet}</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-stone-700 mb-1">{t.accounts || 'Account'}</label>
                    <select 
                      value={partnerForm.accountId}
                      onChange={e => setPartnerForm({...partnerForm, accountId: e.target.value})}
                      className="w-full px-4 py-2 bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      <option value="">{t.selectAccount || '-- Select Account --'}</option>
                      {accounts.map(a => (
                        <option key={a.id} value={a.id}>{a.name} (Rs.{a.currentBalance})</option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              <div className="pt-4 flex justify-end space-x-3">
                <button type="button" onClick={() => setIsPartnerModalOpen(false)} className="px-5 py-2 text-stone-600 font-medium hover:bg-stone-100 rounded-xl">{t.cancel}</button>
                <button type="submit" className="flex items-center space-x-2 px-5 py-2 bg-blue-600 text-white font-medium hover:bg-blue-700 rounded-xl"><Save size={18} /><span>{t.saveEntry}</span></button>
              </div>
            </form>
          </div>
        </div>
        </ErrorBoundary>
      )}

    
      {selectedPartnerForContrib && (
        <AddContributionModal
          partner={selectedPartnerForContrib}
          accounts={accounts}
          isOpen={true}
          onClose={() => setSelectedPartnerForContrib(null)}
        />
      )}
      {selectedPartnerForLedger && (
        <PartnerLedgerModal
          partner={selectedPartnerForLedger}
          accounts={accounts}
          isOpen={true}
          onClose={() => setSelectedPartnerForLedger(null)}
        />
      )}
      {selectedPartyForKhata && (
        <PartyKhataModal
          party={selectedPartyForKhata}
          isOpen={true}
          onClose={() => setSelectedPartyIdForKhata(null)}
        />
      )}
    </div>
  );
}
