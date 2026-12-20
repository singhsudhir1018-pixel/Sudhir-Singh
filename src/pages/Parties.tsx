import React from 'react';
import { useState, useEffect } from 'react';
import { useAppStore } from '../store';
import { translations } from '../lib/translations';
import { Party, Partner, BankAccount } from '../types';
import AddContributionModal from '../components/AddContributionModal';
import PartnerLedgerModal from '../components/PartnerLedgerModal';
import FinancialSummaryHeader from '../components/FinancialSummaryHeader';
import PartyKhataModal from '../components/PartyKhataModal';
import SearchableCategorySelect from '../components/SearchableCategorySelect';
import { ErrorBoundary } from '../components/ErrorBoundary';
import NepaliDate from 'nepali-datetime';
import { collection, onSnapshot, query, where, addDoc, updateDoc, deleteDoc, doc, runTransaction } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { compressImage } from '../lib/imageUtils';
import { useFormatters } from '../hooks/useFormatters';
import { 
  Users, Briefcase, Plus, Search, Edit2, Trash2, BookOpen, 
  ArrowUpRight, ArrowDownRight, ArrowDownLeft, CheckCircle2, X, Save, TrendingUp, Upload, Loader2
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

  const initialParty = { name: '', type: 'BUYER' as 'BUYER' | 'SUPPLIER', phone: '', address: '', panVat: '', pendingBalance: 0, balanceCategory: '', balanceSubCategory: '', balanceReason: '' };
  const initialPartner = { name: '', investmentAmount: 0, profitSharePercentage: 0, phone: '', joiningDateBS: new NepaliDate().format('YYYY MMMM DD'), dividendPayable: 0, accountId: '', paymentMethod: 'CASH', email: '', address: '', photoUrl: '' };
  
  const [partyForm, setPartyForm] = useState(initialParty);
  const [partnerForm, setPartnerForm] = useState(initialPartner);

  useEffect(() => {
    if (!farmId) return;

    const qParties = query(collection(db, 'parties'), where('farmId', '==', farmId));
    const unsubParties = onSnapshot(qParties, (snapshot) => {
      const data: Party[] = [];
      snapshot.forEach(doc => data.push({ id: doc.id, ...doc.data() } as Party));
      data.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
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

  const totalReceivables = parties.filter(p => p.type === 'BUYER').reduce((acc, curr) => acc + (Number(curr.pendingBalance) || 0), 0);
  const totalPayables = parties.filter(p => p.type === 'SUPPLIER').reduce((acc, curr) => acc + (Number(curr.pendingBalance) || 0), 0);
  const totalCapital = partners.reduce((acc, curr) => acc + (Number(curr.investmentAmount) || 0), 0);

  const buyersCount = parties.filter(p => p.type === 'BUYER').length;
  const suppliersCount = parties.filter(p => p.type === 'SUPPLIER').length;

  const filteredParties = parties.filter(p => 
    ((activeTab === 'BUYERS' && p.type === 'BUYER') ||
     (activeTab === 'SUPPLIERS' && p.type === 'SUPPLIER')) &&
    (
      (p.name || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
      (p.phone || '').includes(searchQuery) ||
      (p.address || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
      (p.balanceCategory || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
      (p.balanceSubCategory || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
      (p.balanceReason || '').toLowerCase().includes(searchQuery.toLowerCase())
    )
  );

  const handleSaveParty = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!farmId) return;
    try {
      const bal = Number(partyForm.pendingBalance) || 0;
      const reason = partyForm.balanceReason.trim();
      const balCat = partyForm.balanceCategory.trim();
      const balSubCat = partyForm.balanceSubCategory.trim();
      if (editingId) {
        await updateDoc(doc(db, 'parties', editingId), {
          ...partyForm,
          pendingBalance: bal,
          balanceCategory: balCat,
          balanceSubCategory: balSubCat,
          balanceReason: reason,
        });
      } else {
        await addDoc(collection(db, 'parties'), {
          farmId,
          ...partyForm,
          pendingBalance: bal,
          balanceCategory: balCat,
          balanceSubCategory: balSubCat,
          balanceReason: reason,
          initialBalance: bal,
          initialBalanceDateBS: new NepaliDate().format('YYYY MMMM DD'),
        });
      }
      setIsPartyModalOpen(false);
      setPartyForm(initialParty);
      setEditingId(null);
    } catch (err) {
      console.error(err);
      setIsPartyModalOpen(false);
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
    setPartyForm({
      name: party.name || '',
      type: (party.type as 'BUYER' | 'SUPPLIER') || 'BUYER',
      phone: party.phone || '',
      address: party.address || '',
      panVat: party.panVat || '',
      pendingBalance: Number(party.pendingBalance) || 0,
      balanceCategory: party.balanceCategory || '',
      balanceSubCategory: party.balanceSubCategory || '',
      balanceReason: party.balanceReason || '',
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
                  placeholder={language === 'ne' ? 'नाम, फोन वा ठेगानाबाट खोज्नुहोस्...' : 'Search name, phone or address...'} 
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  className="w-full pl-10 pr-4 py-2 border border-stone-200 rounded-xl focus:outline-none focus:border-green-500 focus:ring-1 focus:ring-green-500"
                />
              </div>
            </div>
            <button
              onClick={() => {
                setPartyForm({
                  ...initialParty,
                  type: activeTab === 'BUYERS' ? 'BUYER' : 'SUPPLIER',
                });
                setEditingId(null);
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
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-sm [&_th]:border [&_th]:border-stone-200 [&_td]:border [&_td]:border-stone-200">
                <thead>
                  <tr className="bg-stone-50 border-b border-stone-200 text-stone-600 font-semibold">
                    <th className="px-2.5 py-2.5 w-px whitespace-nowrap text-center">
                      {language === 'ne' ? 'क्र.स.' : 'S.N.'}
                    </th>
                    <th className="px-3 py-2.5 whitespace-nowrap">
                      {language === 'ne' ? 'नाम' : 'Name'}
                    </th>
                    <th className="px-3 py-2.5 whitespace-nowrap text-center">
                      {language === 'ne' ? 'प्रकार' : 'Type'}
                    </th>
                    <th className="px-3 py-2.5 whitespace-nowrap">
                      {t.phone}
                    </th>
                    <th className="px-3 py-2.5 whitespace-nowrap">
                      {t.address}
                    </th>
                    <th className="px-3 py-2.5 whitespace-nowrap">
                      {language === 'ne' ? 'वर्ग' : 'Category'}
                    </th>
                    <th className="px-3 py-2.5 whitespace-nowrap">
                      {language === 'ne' ? 'कैफियत' : 'Remarks'}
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
                  {filteredParties.map((party, idx) => {
                    const categoryDisplay = party.balanceSubCategory
                      ? `${party.balanceCategory} › ${party.balanceSubCategory}`
                      : party.balanceCategory || '';

                    return (
                      <tr key={party.id} className="hover:bg-stone-50/70 transition-colors">
                        <td className="px-2.5 py-2 w-px whitespace-nowrap text-center text-stone-600 tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <span
                              className={`w-7 h-7 rounded-full inline-flex items-center justify-center font-bold text-xs shrink-0 ${
                                party.type === 'BUYER' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'
                              }`}
                            >
                              {(party.name || '?').charAt(0)}
                            </span>
                            <span className="font-semibold text-stone-900">{party.name}</span>
                          </div>
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap text-center">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-md text-[11px] font-semibold border ${
                              party.type === 'BUYER'
                                ? 'bg-green-50 text-green-700 border-green-200'
                                : 'bg-red-50 text-red-700 border-red-200'
                            }`}
                          >
                            {party.type === 'BUYER' ? t.buyers : t.suppliers}
                          </span>
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap text-stone-700 tabular-nums">
                          {party.phone || <span className="text-stone-400">-</span>}
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap text-stone-700">
                          {party.address || <span className="text-stone-400">-</span>}
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap text-stone-700">
                          {categoryDisplay ? (
                            <span className="inline-block text-[11px] font-medium px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200/80">
                              {categoryDisplay}
                            </span>
                          ) : (
                            <span className="text-stone-400">-</span>
                          )}
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap text-stone-600 max-w-[240px]">
                          <div className="truncate" title={party.balanceReason || ''}>
                            {party.balanceReason || <span className="text-stone-400">-</span>}
                          </div>
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap text-right tabular-nums">
                          {party.type === 'BUYER' ? (
                            party.pendingBalance > 0 ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                                <ArrowDownLeft size={12} className="stroke-[2.5]" />
                                <span>{language === 'ne' ? 'लिन बाँकी' : "You'll Get"}: {formatCurrency(party.pendingBalance)}</span>
                              </span>
                            ) : party.pendingBalance === 0 ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold bg-stone-100 text-stone-600 border border-stone-200">
                                <CheckCircle2 size={12} />
                                <span>{t.settled || 'Settled'}</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-bold bg-blue-50 text-blue-800 border border-blue-200">
                                <span>{language === 'ne' ? 'अग्रिम प्राप्त' : 'Advance'}: {formatCurrency(Math.abs(party.pendingBalance))}</span>
                              </span>
                            )
                          ) : (
                            party.pendingBalance > 0 ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-bold bg-rose-50 text-rose-800 border border-rose-200">
                                <ArrowUpRight size={12} className="stroke-[2.5]" />
                                <span>{language === 'ne' ? 'दिन बाँकी' : "You'll Give"}: {formatCurrency(party.pendingBalance)}</span>
                              </span>
                            ) : party.pendingBalance === 0 ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold bg-stone-100 text-stone-600 border border-stone-200">
                                <CheckCircle2 size={12} />
                                <span>{t.settled || 'Settled'}</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                                <span>{language === 'ne' ? 'अग्रिम भुक्तान' : 'Advance Paid'}: {formatCurrency(Math.abs(party.pendingBalance))}</span>
                              </span>
                            )
                          )}
                        </td>
                        <td className="px-2.5 py-2 w-px whitespace-nowrap text-center">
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
                    );
                  })}
                  {filteredParties.length === 0 && (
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
            <div className="overflow-x-auto">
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
        <div className="fixed inset-0 bg-stone-900/50 flex items-end sm:items-center justify-center p-2 sm:p-4 z-50">
          <div className="bg-white rounded-2xl w-full max-w-lg max-h-[92dvh] flex flex-col shadow-xl overflow-hidden">
            <div className="flex justify-between items-center px-4 sm:px-6 py-4 border-b border-stone-100 shrink-0">
              <h2 className="text-lg sm:text-xl font-bold text-stone-800">{editingId ? t.edit : t.addParty}</h2>
              <button type="button" onClick={() => setIsPartyModalOpen(false)} className="text-stone-400 hover:text-stone-600 p-1.5 rounded-lg hover:bg-stone-100">
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSaveParty} className="flex flex-col flex-1 min-h-0">
              <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
                <div>
                  <label className="block text-sm font-medium text-stone-700 mb-1.5">{t.type}</label>
                  <div className="grid grid-cols-2 gap-3">
                    <button type="button" onClick={() => setPartyForm(prev => ({...prev, type: 'BUYER', balanceCategory: prev.type === 'BUYER' ? prev.balanceCategory : '', balanceSubCategory: prev.type === 'BUYER' ? prev.balanceSubCategory : ''}))} className={`py-2 rounded-xl font-medium border transition-colors text-sm ${partyForm.type === 'BUYER' ? 'bg-green-50 border-green-200 text-green-700' : 'bg-white border-stone-200 text-stone-600 hover:bg-stone-50'}`}>{t.buyers}</button>
                    <button type="button" onClick={() => setPartyForm(prev => ({...prev, type: 'SUPPLIER', balanceCategory: prev.type === 'SUPPLIER' ? prev.balanceCategory : '', balanceSubCategory: prev.type === 'SUPPLIER' ? prev.balanceSubCategory : ''}))} className={`py-2 rounded-xl font-medium border transition-colors text-sm ${partyForm.type === 'SUPPLIER' ? 'bg-red-50 border-red-200 text-red-700' : 'bg-white border-stone-200 text-stone-600 hover:bg-stone-50'}`}>{t.suppliers}</button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-sm font-medium text-stone-700 mb-1">{t.party} {t.name}</label>
                    <input type="text" required value={partyForm.name} onChange={e => setPartyForm({...partyForm, name: e.target.value})} className="w-full px-3.5 py-2 border border-stone-200 rounded-xl focus:ring-2 focus:ring-green-500 text-sm" />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-stone-700 mb-1">{t.phone}</label>
                    <input type="text" value={partyForm.phone} onChange={e => setPartyForm({...partyForm, phone: e.target.value})} placeholder={language === 'ne' ? 'ऐच्छिक' : 'Optional'} className="w-full px-3.5 py-2 border border-stone-200 rounded-xl focus:ring-2 focus:ring-green-500 text-sm" />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-stone-700 mb-1">{t.address}</label>
                  <input
                    type="text"
                    value={partyForm.address}
                    onChange={e => setPartyForm({...partyForm, address: e.target.value})}
                    placeholder={language === 'ne' ? 'जस्तै: विराटनगर-५, मोरङ' : 'e.g., Biratnagar-5, Morang'}
                    className="w-full px-3.5 py-2 border border-stone-200 rounded-xl focus:ring-2 focus:ring-green-500 text-sm"
                  />
                </div>

                <div className="p-3.5 bg-stone-50 rounded-xl border border-stone-200 space-y-3.5">
                  <div>
                    <div className="flex items-center justify-between mb-1 gap-2">
                      <label className="block text-sm font-semibold text-stone-800">
                        {editingId
                          ? (partyForm.type === 'BUYER'
                              ? (language === 'ne' ? 'लिन बाँकी उधारो रकम (Rs.)' : 'Pending Receivable (To Get)')
                              : (language === 'ne' ? 'तिर्न बाँकी उधारो रकम (Rs.)' : 'Pending Payable (To Pay)'))
                          : (partyForm.type === 'BUYER'
                              ? (language === 'ne' ? 'सुरुवाती लिन बाँकी उधारो (ग्राहकबाट पाउनुपर्ने)' : 'Opening Receivable (To Get from Buyer)')
                              : (language === 'ne' ? 'सुरुवाती तिर्न बाँकी उधारो (आपूर्तिकर्तालाई दिनुपर्ने)' : 'Opening Payable (To Pay Supplier)'))}
                      </label>
                      {editingId && partyForm.pendingBalance !== 0 && (
                        <button
                          type="button"
                          onClick={() => setPartyForm({ ...partyForm, pendingBalance: 0 })}
                          className="text-[11px] font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 px-2 py-0.5 rounded-md border border-emerald-200 transition-colors shrink-0"
                        >
                          {language === 'ne' ? '० (चुक्ता)' : 'Set 0'}
                        </button>
                      )}
                    </div>
                    <input
                      type="number"
                      required
                      value={partyForm.pendingBalance}
                      onChange={e => setPartyForm({...partyForm, pendingBalance: Number(e.target.value)})}
                      className="w-full px-3.5 py-2 bg-white border border-stone-200 rounded-xl focus:ring-2 focus:ring-green-500 font-semibold text-sm"
                    />
                    <p className="text-[11px] text-stone-500 mt-1">
                      {partyForm.type === 'BUYER'
                        ? (language === 'ne'
                            ? 'यो ग्राहकसँग पहिलेदेखि पाउन बाँकी (लिनुपर्ने उधारो) रकम हो भने यहाँ राख्नुहोस् (नभए ० राख्नुहोस्)।'
                            : 'Enter any existing receivable amount owed by this buyer (or 0 if none).')
                        : (language === 'ne'
                            ? 'यो आपूर्तिकर्तालाई पहिलेदेखि दिन बाँकी (तिर्नुपर्ने उधारो) रकम हो भने यहाँ राख्नुहोस् (नभए ० राख्नुहोस्)।'
                            : 'Enter any existing payable amount you owe this supplier (or 0 if none).')}
                    </p>
                  </div>

                  <div className="pt-2.5 border-t border-stone-200/80 space-y-3">
                    <div>
                      <p className="text-xs font-semibold text-stone-700 mb-2">
                        {language === 'ne'
                          ? 'के को बाँकी हिसाब / उधारो हो? (वर्ग तथा उप-वर्ग छान्नुहोस्)'
                          : 'What is this Balance / Udharo For? (Select Category & Sub-Category)'}
                      </p>
                      <SearchableCategorySelect
                        type={partyForm.type === 'BUYER' ? 'INCOME' : 'EXPENSE'}
                        selectedCategoryName={partyForm.balanceCategory}
                        selectedSubCategoryName={partyForm.balanceSubCategory}
                        onCategoryChange={(val) => setPartyForm(prev => ({ ...prev, balanceCategory: val }))}
                        onSubCategoryChange={(val) => setPartyForm(prev => ({ ...prev, balanceSubCategory: val }))}
                        inlineDropdown={true}
                      />
                    </div>

                    <div className="bg-white p-3 rounded-xl border border-stone-200">
                      <label className="block text-sm font-semibold text-stone-800 mb-1">
                        {language === 'ne' ? 'विवरण / कैफियत (Remarks)' : 'Remarks / Description'}
                      </label>
                      <textarea
                        rows={2}
                        value={partyForm.balanceReason}
                        onChange={e => setPartyForm({...partyForm, balanceReason: e.target.value})}
                        placeholder={
                          partyForm.type === 'BUYER'
                            ? (language === 'ne' ? 'जस्तै: मिति २०८३ वैशाखको कुखुरा बिक्री उधारो' : 'e.g., Credit details for chicken / egg sales')
                            : (language === 'ne' ? 'जस्तै: बिल नं. १२३ दाना खरिदको बाँकी' : 'e.g., Bill details for feed / chicks / medicine')
                        }
                        className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-green-500 text-sm resize-none"
                      />
                      <p className="text-[11px] text-stone-500 mt-1">
                        {language === 'ne'
                          ? 'यहाँ छानिएको वर्ग/उप-वर्ग कारोबारको वर्ग कोलममा र विवरण कारोबारको कैफियत (Remarks) मा देखिनेछ।'
                          : 'Selected category appears in the Transaction Category column, and remarks appear in Transaction Notes.'}
                      </p>
                    </div>
                  </div>
                </div>

                {editingId && (
                  <p className="text-[11px] text-stone-500 bg-stone-50 p-2.5 rounded-xl border border-stone-200">
                    {language === 'ne'
                      ? 'नोट: यदि आपूर्तिकर्तालाई पैसा तिरिसक्नुभएको छ वा हिसाब चुक्ता भइसकेको छ भने माथि बाँकी रकम ० (शून्य) राखेर सेभ गर्नुहोस्।'
                      : 'Note: If this party has already been paid or settled, set Pending Balance to 0 and save.'}
                  </p>
                )}
              </div>

              <div className="shrink-0 px-4 sm:px-6 py-3.5 border-t border-stone-200 bg-stone-50 flex items-center justify-end gap-2.5">
                <button type="button" onClick={() => setIsPartyModalOpen(false)} className="px-4 py-2 text-stone-700 bg-white border border-stone-200 font-medium hover:bg-stone-100 rounded-xl text-sm">
                  {t.cancel}
                </button>
                <button type="submit" className="flex items-center space-x-2 px-5 py-2 bg-green-600 text-white font-semibold hover:bg-green-700 rounded-xl text-sm shadow-xs">
                  <Save size={17} />
                  <span>{t.saveEntry}</span>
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
