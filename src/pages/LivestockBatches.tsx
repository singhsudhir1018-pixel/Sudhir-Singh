import React, { useState, useEffect, useMemo } from 'react';
import { useAppStore } from '../store';
import { translations } from '../lib/translations';
import { Batch, LivestockLog, LivestockSpecies, Party, Transaction, BankAccount } from '../types';
import { db } from '../lib/firebase';
import {
  collection,
  onSnapshot,
  query,
  where,
  doc,
  addDoc,
  runTransaction,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import NepaliDate from 'nepali-datetime';
import { useFormatters } from '../hooks/useFormatters';
import { getTxPartyDelta } from '../lib/firestoreAtomic';
import { generateNextPartyCode } from '../lib/partyCodeHelper';
import {
  Bird,
  Fish,
  Plus,
  Search,
  Skull,
  ShoppingBag,
  Layers,
  HeartPulse,
} from 'lucide-react';
import {
  QuickEventType,
  SpeciesMeta,
  getSpeciesList,
  getSpeciesMeta,
  getAliveCount,
  getBatchFinancials,
  computeSalePaymentReconciliation,
  findMatchingTransactionForSaleLog,
} from '../components/livestock/livestockUtils';
import LivestockBatchTable from '../components/livestock/LivestockBatchTable';
import LivestockBatchModal, { LivestockBatchFormState } from '../components/livestock/LivestockBatchModal';
import LivestockEventModal, { LivestockEventFormState } from '../components/livestock/LivestockEventModal';
import LivestockHistoryModal, { EditLivestockLogPayload } from '../components/livestock/LivestockHistoryModal';

export default function LivestockBatches() {
  const { language, farmId } = useAppStore();
  const t = translations[language];
  const { formatDate, formatNumber, formatCurrency } = useFormatters();

  const SPECIES_LIST: SpeciesMeta[] = useMemo(() => getSpeciesList(t), [t]);

  // Data state
  const [batches, setBatches] = useState<Batch[]>([]);
  const [logs, setLogs] = useState<LivestockLog[]>([]);
  const [parties, setParties] = useState<Party[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [accounts, setAccounts] = useState<BankAccount[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [speciesFilter, setSpeciesFilter] = useState<LivestockSpecies | 'ALL'>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'COMPLETED'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Add/Edit Batch Modal
  const [isBatchModalOpen, setIsBatchModalOpen] = useState(false);
  const [editingBatch, setEditingBatch] = useState<Batch | null>(null);
  const [batchForm, setBatchForm] = useState<LivestockBatchFormState>({
    species: 'CHICKEN',
    batchName: '',
    supplierId: '',
    supplierName: '',
    startDateBS: new NepaliDate().format('YYYY MMMM DD'),
    initialCount: '',
    unitPrice: '',
    purchaseTotalCost: '',
    status: 'ACTIVE',
    notes: '',
    addCreditDueToSupplier: false,
    paymentMethod: 'CASH',
  });
  const [batchError, setBatchError] = useState<string | null>(null);
  const [isSavingBatch, setIsSavingBatch] = useState(false);

  // Quick Event Modal (MORTALITY / ADDITION / SALE)
  const [eventTargetBatch, setEventTargetBatch] = useState<Batch | null>(null);
  const [eventType, setEventType] = useState<QuickEventType>('MORTALITY');
  const [eventForm, setEventForm] = useState<LivestockEventFormState>({
    quantity: '',
    dateBS: new NepaliDate().format('YYYY MMMM DD'),
    partyId: '',
    partyName: '',
    amount: '',
    receivedAmount: '',
    paymentMethod: 'CASH',
    accountId: '',
    addCreditDueToParty: false,
    notes: '',
  });
  const [eventError, setEventError] = useState<string | null>(null);
  const [isSavingEvent, setIsSavingEvent] = useState(false);

  // History / Ledger Modal
  const [historyBatch, setHistoryBatch] = useState<Batch | null>(null);
  const [revertingLogId, setRevertingLogId] = useState<string | null>(null);

  // Delete Batch Confirmation Modal
  const [deleteTargetBatch, setDeleteTargetBatch] = useState<Batch | null>(null);
  const [isDeletingBatch, setIsDeletingBatch] = useState(false);

  // Subscriptions
  useEffect(() => {
    if (!farmId) return;
    setLoading(true);

    const unsubBatches = onSnapshot(
      query(collection(db, 'batches'), where('farmId', '==', farmId)),
      (snap) => {
        const list: Batch[] = [];
        snap.forEach((d) => {
          const data = d.data() as Omit<Batch, 'id'>;
          if (data.type === 'LIVESTOCK' || data.type !== 'CROP') {
            list.push({ id: d.id, ...data } as Batch);
          }
        });
        list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        setBatches(list);
        setLoading(false);
      },
      () => setLoading(false)
    );

    const unsubLogs = onSnapshot(
      query(collection(db, 'livestockLogs'), where('farmId', '==', farmId)),
      (snap) => {
        const list: LivestockLog[] = [];
        snap.forEach((d) => list.push({ id: d.id, ...d.data() } as LivestockLog));
        list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        setLogs(list);
      }
    );

    const unsubParties = onSnapshot(
      query(collection(db, 'parties'), where('farmId', '==', farmId)),
      (snap) => {
        const list: Party[] = [];
        snap.forEach((d) => list.push({ id: d.id, ...d.data() } as Party));
        setParties(list);
      }
    );

    const unsubTxs = onSnapshot(
      query(collection(db, 'transactions'), where('farmId', '==', farmId)),
      (snap) => {
        const list: Transaction[] = [];
        snap.forEach((d) => list.push({ id: d.id, ...d.data() } as Transaction));
        setTransactions(list);
      }
    );

    const unsubAccounts = onSnapshot(
      query(collection(db, 'bankAccounts'), where('farmId', '==', farmId)),
      (snap) => {
        const list: BankAccount[] = [];
        snap.forEach((d) => list.push({ id: d.id, ...d.data() } as BankAccount));
        setAccounts(list);
      }
    );

    return () => {
      unsubBatches();
      unsubLogs();
      unsubParties();
      unsubTxs();
      unsubAccounts();
    };
  }, [farmId]);

  const suppliers = useMemo(() => parties.filter((p) => p.type === 'SUPPLIER'), [parties]);
  const buyers = useMemo(() => parties.filter((p) => p.type === 'BUYER'), [parties]);

  const getSpeciesLabel = (species?: LivestockSpecies) => {
    const meta = getSpeciesMeta(SPECIES_LIST, species);
    return language === 'ne' ? meta.labelNe : meta.labelEn;
  };

  const getSupplierDisplay = (b: Batch) => {
    if (b.supplierId) {
      const found = parties.find((p) => p.id === b.supplierId);
      if (found) return found.name;
    }
    return b.supplierName || (language === 'ne' ? 'उल्लेख नभएको' : 'Not specified');
  };

  const saleReconciliation = useMemo(
    () => computeSalePaymentReconciliation(logs, transactions, parties),
    [logs, transactions, parties]
  );

  const computeBatchFinancials = (b: Batch) =>
    getBatchFinancials(b, transactions, saleReconciliation, logs);

  // Global KPI summaries
  const summaryStats = useMemo(() => {
    let totalAlive = 0;
    let totalPurchasedAndAdded = 0;
    let totalDead = 0;
    let totalSold = 0;
    let totalSaleIncome = 0;
    const aliveBySpecies: Record<LivestockSpecies, number> = {
      CHICKEN: 0,
      DUCK: 0,
      GOAT: 0,
      FISH: 0,
      PIG: 0,
      CATTLE: 0,
      OTHER: 0,
    };

    batches.forEach((b) => {
      const alive = getAliveCount(b);
      const sp = b.species || 'OTHER';
      aliveBySpecies[sp] = (aliveBySpecies[sp] || 0) + alive;
      totalAlive += alive;
      totalPurchasedAndAdded += (Number(b.initialCount) || 0) + (Number(b.addedCount) || 0);
      totalDead += Number(b.deadCount) || 0;
      totalSold += Number(b.soldCount) || 0;
      totalSaleIncome += getBatchFinancials(b, transactions, saleReconciliation, logs).totalIncome;
    });

    const overallMortalityPct =
      totalPurchasedAndAdded > 0 ? ((totalDead / totalPurchasedAndAdded) * 100).toFixed(1) : '0.0';

    return {
      totalAlive,
      totalPurchasedAndAdded,
      totalDead,
      totalSold,
      totalSaleIncome,
      overallMortalityPct,
      aliveBySpecies,
    };
  }, [batches, transactions, saleReconciliation, logs]);

  const filteredBatches = useMemo(() => {
    return batches.filter((b) => {
      if (speciesFilter !== 'ALL' && (b.species || 'OTHER') !== speciesFilter) return false;
      if (statusFilter !== 'ALL' && b.status !== statusFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const nameMatch = (b.batchName || '').toLowerCase().includes(q);
        const supplierMatch = getSupplierDisplay(b).toLowerCase().includes(q);
        const speciesMatch = getSpeciesLabel(b.species).toLowerCase().includes(q);
        if (!nameMatch && !supplierMatch && !speciesMatch) return false;
      }
      return true;
    });
  }, [batches, speciesFilter, statusFilter, searchQuery, parties, language]);

  // Open Add Batch modal
  const openAddBatchModal = () => {
    setEditingBatch(null);
    const defaultSpecies: LivestockSpecies = speciesFilter !== 'ALL' ? speciesFilter : 'CHICKEN';
    const meta = getSpeciesMeta(SPECIES_LIST, defaultSpecies);
    const nextNum = batches.filter((b) => (b.species || 'OTHER') === defaultSpecies).length + 1;
    setBatchForm({
      species: defaultSpecies,
      batchName: `${language === 'ne' ? meta.defaultBatchNe : meta.defaultBatchEn} #${nextNum}`,
      supplierId: '',
      supplierName: '',
      startDateBS: new NepaliDate().format('YYYY MMMM DD'),
      initialCount: '',
      unitPrice: '',
      purchaseTotalCost: '',
      status: 'ACTIVE',
      notes: '',
      addCreditDueToSupplier: false,
      paymentMethod: 'CASH',
    });
    setBatchError(null);
    setIsBatchModalOpen(true);
  };

  const openEditBatchModal = (b: Batch) => {
    setEditingBatch(b);
    setBatchForm({
      species: b.species || 'OTHER',
      batchName: b.batchName,
      supplierId: b.supplierId || '',
      supplierName: b.supplierName || '',
      startDateBS: b.startDateBS || new NepaliDate().format('YYYY MMMM DD'),
      initialCount: (b.initialCount ?? 0).toString(),
      unitPrice: b.unitPrice ? b.unitPrice.toString() : '',
      purchaseTotalCost: b.purchaseTotalCost ? b.purchaseTotalCost.toString() : '',
      status: b.status || 'ACTIVE',
      notes: b.notes || '',
      addCreditDueToSupplier: false,
      paymentMethod: 'CASH',
    });
    setBatchError(null);
    setIsBatchModalOpen(true);
  };

  // Auto-calculate total purchase cost when quantity & unit price change
  const handleBatchNumberChange = (field: 'initialCount' | 'unitPrice' | 'purchaseTotalCost', val: string) => {
    setBatchForm((prev) => {
      const next = { ...prev, [field]: val };
      if (field === 'initialCount' || field === 'unitPrice') {
        const q = Number(field === 'initialCount' ? val : prev.initialCount);
        const u = Number(field === 'unitPrice' ? val : prev.unitPrice);
        if (q > 0 && u > 0) {
          next.purchaseTotalCost = Math.round(q * u).toString();
        }
      }
      return next;
    });
  };

  const handleSaveBatch = async (e: React.FormEvent | null, saveMode: 'SAVE_ONLY' | 'SAVE_AND_TX' = 'SAVE_ONLY') => {
    if (e) e.preventDefault();
    if (!farmId || isSavingBatch) return;

    const initialQty = Number(batchForm.initialCount);
    if (!batchForm.batchName.trim()) {
      setBatchError(language === 'ne' ? 'कृपया ब्याचको नाम लेख्नुहोस्।' : 'Please enter a batch name.');
      return;
    }
    if (isNaN(initialQty) || initialQty < 0) {
      setBatchError(language === 'ne' ? 'कृपया सही संख्या लेख्नुहोस्।' : 'Please enter a valid quantity.');
      return;
    }

    const totalCost = Number(batchForm.purchaseTotalCost) || 0;
    const unitPrice = Number(batchForm.unitPrice) || (initialQty > 0 && totalCost > 0 ? Math.round((totalCost / initialQty) * 100) / 100 : 0);
    const resolvedSupplier = parties.find((p) => p.id === batchForm.supplierId);
    const resolvedSupplierName = resolvedSupplier ? resolvedSupplier.name : batchForm.supplierName.trim();
    const spMeta = getSpeciesMeta(SPECIES_LIST, batchForm.species);

    setIsSavingBatch(true);
    setBatchError(null);

    try {
      if (editingBatch) {
        const minRequired = (Number(editingBatch.deadCount) || 0) + (Number(editingBatch.soldCount) || 0) - (Number(editingBatch.addedCount) || 0);
        if (initialQty < minRequired) {
          setBatchError(
            language === 'ne'
              ? `किनेको संख्या पहिले नै दर्ता भएको मृत्यु र बिक्री (${minRequired}) भन्दा कम हुन सक्दैन।`
              : `Purchased quantity cannot be less than recorded dead + sold minus additions (${minRequired}).`
          );
          setIsSavingBatch(false);
          return;
        }

        const hasPurchaseTx = transactions.some(
          (tx) =>
            tx.batchId === editingBatch.id &&
            tx.type === 'EXPENSE' &&
            (tx.notes?.includes('[Batch Purchase]') || tx.category === 'Livestock Purchase')
        );
        const batchUpdate: Record<string, any> = {
          batchName: batchForm.batchName.trim(),
          type: 'LIVESTOCK',
          species: batchForm.species,
          speciesLabel: language === 'ne' ? spMeta.labelNe : spMeta.labelEn,
          supplierId: batchForm.supplierId || '',
          supplierName: resolvedSupplierName,
          startDateBS: batchForm.startDateBS,
          initialCount: initialQty,
          unitPrice,
          purchaseTotalCost: totalCost,
          status: batchForm.status,
          notes: batchForm.notes.trim(),
        };
        if (!hasPurchaseTx) {
          const oldCost = Number(editingBatch.purchaseTotalCost) || 0;
          const curExp = Number(editingBatch.totalExpense) || 0;
          batchUpdate.totalExpense = Math.max(0, curExp - oldCost + totalCost);
        }
        await updateDoc(doc(db, 'batches', editingBatch.id), batchUpdate);
      } else {
        const totalCostVal = Number(batchForm.purchaseTotalCost) || 0;
        if (saveMode === 'SAVE_AND_TX' && totalCostVal <= 0) {
          setBatchError(
            language === 'ne'
              ? 'Transaction मा थप्नको लागि जम्मा खरिद रकम (Rs.) लेख्नुहोस्।'
              : 'Please enter Total Purchase Cost (Rs.) to add to Transactions.'
          );
          setIsSavingBatch(false);
          return;
        }

        await runTransaction(db, async (transaction) => {
          const batchRef = doc(collection(db, 'batches'));
          const logRef = doc(collection(db, 'livestockLogs'));
          const shouldCreateTx = saveMode === 'SAVE_AND_TX' && totalCost > 0;
          const shouldAddCreditOnly = saveMode === 'SAVE_ONLY' && batchForm.addCreditDueToSupplier && Boolean(batchForm.supplierId) && totalCost > 0;

          let accRef: any = null;
          let accDoc: any = null;
          let resolvedAccountId = '';
          if (shouldCreateTx) {
            const match = accounts.find((a) => a.type === batchForm.paymentMethod);
            if (match) {
              resolvedAccountId = match.id;
              accRef = doc(db, 'bankAccounts', match.id);
              accDoc = await transaction.get(accRef);
            }
          }

          let supRef: any = null;
          let supDoc: any = null;
          if (shouldAddCreditOnly && batchForm.supplierId) {
            supRef = doc(db, 'parties', batchForm.supplierId);
            supDoc = await transaction.get(supRef);
          }

          let txId = '';
          if (shouldCreateTx) {
            const txRef = doc(collection(db, 'transactions'));
            txId = txRef.id;

            if (!resolvedAccountId) {
              accRef = doc(collection(db, 'bankAccounts'));
              transaction.set(accRef, {
                farmId,
                name: batchForm.paymentMethod === 'CASH' ? 'Cash' : batchForm.paymentMethod === 'BANK' ? 'Bank' : 'Wallet',
                type: batchForm.paymentMethod,
                accountNumber: '',
                bankName: '',
                initialBalance: 0,
                currentBalance: -totalCost,
                status: 'ACTIVE',
                createdAt: Date.now(),
              });
              resolvedAccountId = accRef.id;
            } else if (accDoc && accDoc.exists()) {
              transaction.update(accRef, {
                currentBalance: (Number(accDoc.data().currentBalance) || 0) - totalCost,
              });
            }

            transaction.set(txRef, {
              farmId,
              type: 'EXPENSE',
              amount: totalCost,
              category: 'Livestock Purchase',
              subCategory: spMeta.labelEn,
              partyId: batchForm.supplierId || '',
              batchId: batchRef.id,
              accountId: resolvedAccountId,
              paymentMethod: batchForm.paymentMethod,
              partyBalanceEffect: 'NONE',
              dateBS: batchForm.startDateBS,
              notes: `[Batch Purchase] ${batchForm.batchName.trim()} (${initialQty} pcs)${batchForm.notes.trim() ? ` - ${batchForm.notes.trim()}` : ''}`,
              createdAt: Date.now(),
              createdBy: 'user',
            });
          } else if (shouldAddCreditOnly && supDoc && supDoc.exists()) {
            const curBal = Number(supDoc.data().pendingBalance) || 0;
            transaction.update(supRef, { pendingBalance: curBal + totalCost });
          }

          transaction.set(batchRef, {
            farmId,
            batchName: batchForm.batchName.trim(),
            type: 'LIVESTOCK',
            species: batchForm.species,
            speciesLabel: language === 'ne' ? spMeta.labelNe : spMeta.labelEn,
            supplierId: batchForm.supplierId || '',
            supplierName: resolvedSupplierName,
            startDateBS: batchForm.startDateBS,
            initialCount: initialQty,
            addedCount: 0,
            deadCount: 0,
            soldCount: 0,
            unitPrice,
            purchaseTotalCost: totalCost,
            notes: batchForm.notes.trim(),
            status: batchForm.status,
            totalExpense: totalCost,
            totalIncome: 0,
            createdAt: Date.now(),
          });

          transaction.set(logRef, {
            farmId,
            batchId: batchRef.id,
            batchName: batchForm.batchName.trim(),
            species: batchForm.species,
            eventType: 'INITIAL',
            quantity: initialQty,
            dateBS: batchForm.startDateBS,
            partyId: batchForm.supplierId || '',
            partyName: resolvedSupplierName,
            amount: totalCost,
            notes: batchForm.notes.trim() || (shouldAddCreditOnly ? (language === 'ne' ? 'प्रारम्भिक खरिद (उधारो)' : 'Initial purchase (Credit)') : (language === 'ne' ? 'प्रारम्भिक खरिद' : 'Initial purchase')),
            transactionId: txId,
            createdAt: Date.now(),
          });
        });
      }

      setIsBatchModalOpen(false);
      setEditingBatch(null);
    } catch (err) {
      console.error('Error saving batch:', err);
      setBatchError(language === 'ne' ? 'ब्याच सुरक्षित गर्न सकिएन। पुन: प्रयास गर्नुहोस्।' : 'Failed to save batch. Please try again.');
    } finally {
      setIsSavingBatch(false);
    }
  };

  // Quick-add Buyer directly from the Sale modal
  const handleQuickAddBuyer = async (data: { name: string; phone: string; address: string }) => {
    if (!farmId) return null;
    const trimmedName = data.name.trim();
    const trimmedPhone = data.phone.trim();
    const trimmedAddress = data.address.trim();
    const now = Date.now();
    const dateBS = new NepaliDate().format('YYYY MMMM DD');
    const payload = {
      farmId,
      partyCode: generateNextPartyCode(parties, 'BUYER'),
      name: trimmedName,
      type: 'BUYER' as const,
      phone: trimmedPhone,
      address: trimmedAddress,
      pendingBalance: 0,
      balanceCategory: 'Livestock Sale',
      balanceSubCategory: '',
      balanceReason: '',
      initialBalance: 0,
      initialBalanceDateBS: dateBS,
      createdAt: now,
    };
    const docRef = await addDoc(collection(db, 'parties'), payload);
    setParties((prev) =>
      prev.some((p) => p.id === docRef.id) ? prev : [{ id: docRef.id, ...payload } as Party, ...prev]
    );
    return { id: docRef.id, name: trimmedName };
  };

  // Quick-add Cash/Bank/Wallet Account directly from Sale / Event modal
  const handleQuickAddAccount = async (data: {
    name: string;
    type: 'CASH' | 'BANK' | 'WALLET';
    bankName?: string;
    accountNumber?: string;
  }) => {
    if (!farmId) return null;
    const docRef = await addDoc(collection(db, 'bankAccounts'), {
      farmId,
      name: data.name,
      type: data.type,
      bankName: data.bankName || '',
      accountNumber: data.accountNumber || '',
      initialBalance: 0,
      currentBalance: 0,
      status: 'ACTIVE',
      createdAt: Date.now(),
    });
    return { id: docRef.id, name: data.name, type: data.type };
  };

  // Open Quick Event Modal
  const openEventModal = (batch: Batch, type: QuickEventType) => {
    const defaultCashAcc = accounts.find((a) => a.status !== 'INACTIVE' && a.type === 'CASH');
    setEventTargetBatch(batch);
    setEventType(type);
    setEventForm({
      quantity: '',
      dateBS: new NepaliDate().format('YYYY MMMM DD'),
      partyId: type === 'ADDITION' ? batch.supplierId || '' : '',
      partyName: type === 'ADDITION' ? batch.supplierName || '' : '',
      amount: '',
      receivedAmount: '',
      paymentMethod: 'CASH',
      accountId: defaultCashAcc?.id || '',
      addCreditDueToParty: type === 'SALE',
      notes: '',
    });
    setEventError(null);
  };

  const handleSaveEvent = async (
    e: React.FormEvent | null,
    saveMode: 'SAVE_ONLY' | 'SAVE_AND_TX' = 'SAVE_ONLY',
    pendingNewBuyer?: { name: string; phone: string; address: string } | null
  ) => {
    if (e) e.preventDefault();
    if (!farmId || !eventTargetBatch || isSavingEvent) return;

    const qty = Number(eventForm.quantity);
    const alive = getAliveCount(eventTargetBatch);

    if (isNaN(qty) || qty <= 0) {
      setEventError(language === 'ne' ? 'कृपया १ वा सोभन्दा बढी संख्या लेख्नुहोस्।' : 'Please enter a quantity greater than 0.');
      return;
    }

    if ((eventType === 'MORTALITY' || eventType === 'SALE') && qty > alive) {
      setEventError(
        language === 'ne'
          ? `हाल जिउँदो संख्या (${alive}) भन्दा बढी दर्ता गर्न मिल्दैन।`
          : `Quantity cannot exceed currently alive stock (${alive}).`
      );
      return;
    }

    const amount = Number(eventForm.amount) || 0;
    const rawReceived = eventType === 'SALE' ? (Number(eventForm.receivedAmount) || 0) : amount;

    if (eventType === 'SALE' && rawReceived > amount) {
      setEventError(
        language === 'ne'
          ? 'प्राप्त रकम जम्मा बिक्री रकमभन्दा बढी हुन सक्दैन।'
          : 'Received amount cannot exceed Total Sale Amount.'
      );
      return;
    }

    const receivedAmount = eventType === 'SALE' ? Math.max(0, Math.min(amount, rawReceived)) : amount;
    const remainingAmount = eventType === 'SALE' ? Math.max(0, amount - receivedAmount) : 0;

    if ((eventType === 'ADDITION' || eventType === 'SALE') && saveMode === 'SAVE_AND_TX' && amount <= 0) {
      setEventError(
        language === 'ne'
          ? 'Transaction मा थप्नको लागि जम्मा रकम (Rs.) लेख्नुहोस्।'
          : 'Please enter Total Amount (Rs.) to record in Transactions.'
      );
      return;
    }

    const willCreateInlineBuyer =
      eventType === 'SALE' && !eventForm.partyId && Boolean(pendingNewBuyer?.name?.trim());
    const hasEffectiveParty = Boolean(eventForm.partyId || willCreateInlineBuyer);

    if (eventType === 'SALE' && saveMode === 'SAVE_AND_TX' && remainingAmount > 0 && !hasEffectiveParty) {
      setEventError(
        language === 'ne'
          ? 'बाँकी रकम (उधारो) भएकोले कृपया क्रेता/ग्राहक छान्नुहोस् वा नयाँ थप्नुहोस्।'
          : 'Please select or add a Buyer/Customer when there is a remaining credit balance.'
      );
      return;
    }

    const selectedParty = parties.find((p) => p.id === eventForm.partyId);
    const initialResolvedPartyName = selectedParty
      ? selectedParty.name
      : willCreateInlineBuyer
      ? pendingNewBuyer!.name.trim()
      : eventForm.partyName.trim();

    setIsSavingEvent(true);
    setEventError(null);

    try {
      await runTransaction(db, async (transaction) => {
        const batchRef = doc(db, 'batches', eventTargetBatch.id);
        const batchSnap = await transaction.get(batchRef);
        if (!batchSnap.exists()) throw new Error('Batch not found');
        const currentBatch = batchSnap.data() as Batch;

        const currentAlive =
          (Number(currentBatch.initialCount) || 0) +
          (Number(currentBatch.addedCount) || 0) -
          (Number(currentBatch.deadCount) || 0) -
          (Number(currentBatch.soldCount) || 0);

        if ((eventType === 'MORTALITY' || eventType === 'SALE') && qty > currentAlive) {
          throw new Error(
            language === 'ne'
              ? `हाल जिउँदो संख्या (${currentAlive}) भन्दा बढी दर्ता गर्न मिल्दैन।`
              : `Cannot exceed live stock (${currentAlive}).`
          );
        }

        const shouldRecordTx =
          (eventType === 'SALE' || eventType === 'ADDITION') && saveMode === 'SAVE_AND_TX' && amount > 0;
        const needAccount =
          shouldRecordTx && (eventType === 'ADDITION' || (eventType === 'SALE' && receivedAmount > 0));
        const creditTxDue =
          eventType === 'SALE' && shouldRecordTx && remainingAmount > 0 && hasEffectiveParty
            ? remainingAmount
            : 0;

        const creditOnlyDue =
          saveMode === 'SAVE_ONLY' &&
          eventForm.addCreditDueToParty &&
          hasEffectiveParty &&
          amount > 0
            ? eventType === 'SALE'
              ? remainingAmount > 0
                ? remainingAmount
                : receivedAmount === 0
                ? amount
                : 0
              : amount
            : 0;

        const shouldUpdatePartyDue = creditTxDue > 0 || creditOnlyDue > 0;

        let accRef: any = null;
        let accDoc: any = null;
        let resolvedAccountId = '';
        if (needAccount) {
          const activeList = accounts.filter((a) => a.status !== 'INACTIVE');
          const match =
            (eventForm.accountId
              ? activeList.find((a) => a.id === eventForm.accountId) ||
                accounts.find((a) => a.id === eventForm.accountId)
              : null) ||
            activeList.find((a) => a.type === eventForm.paymentMethod) ||
            accounts.find((a) => a.type === eventForm.paymentMethod);

          if (match) {
            resolvedAccountId = match.id;
            accRef = doc(db, 'bankAccounts', match.id);
            accDoc = await transaction.get(accRef);
          }
        }

        let partyRef: any = null;
        let partyDoc: any = null;
        let effectivePartyId = eventForm.partyId || '';
        const effectivePartyName = initialResolvedPartyName;
        if (shouldUpdatePartyDue && !willCreateInlineBuyer && eventForm.partyId) {
          partyRef = doc(db, 'parties', eventForm.partyId);
          partyDoc = await transaction.get(partyRef);
        }

        // Write phase
        const spLabel = getSpeciesMeta(SPECIES_LIST, currentBatch.species).labelEn;

        if (willCreateInlineBuyer && pendingNewBuyer) {
          const newBuyerRef = doc(collection(db, 'parties'));
          effectivePartyId = newBuyerRef.id;
          const initialDue = creditTxDue > 0 ? creditTxDue : creditOnlyDue > 0 ? creditOnlyDue : 0;
          transaction.set(newBuyerRef, {
            farmId,
            partyCode: generateNextPartyCode(parties, 'BUYER'),
            name: pendingNewBuyer.name.trim(),
            type: 'BUYER',
            phone: pendingNewBuyer.phone.trim(),
            address: pendingNewBuyer.address.trim(),
            pendingBalance: initialDue,
            balanceCategory: 'Livestock Sale',
            balanceSubCategory: spLabel,
            balanceReason: '',
            initialBalance: 0,
            initialBalanceDateBS: eventForm.dateBS,
            createdAt: Date.now(),
          });
        }

        const updatePayload: Record<string, any> = {};
        if (eventType === 'MORTALITY') {
          updatePayload.deadCount = (Number(currentBatch.deadCount) || 0) + qty;
        } else if (eventType === 'ADDITION') {
          updatePayload.addedCount = (Number(currentBatch.addedCount) || 0) + qty;
          if (!shouldRecordTx && amount > 0) {
            updatePayload.purchaseTotalCost = (Number(currentBatch.purchaseTotalCost) || 0) + amount;
          }
          if (amount > 0) {
            updatePayload.totalExpense = (Number(currentBatch.totalExpense) || 0) + amount;
          }
        } else if (eventType === 'SALE') {
          updatePayload.soldCount = (Number(currentBatch.soldCount) || 0) + qty;
          if (receivedAmount > 0) {
            updatePayload.totalIncome = (Number(currentBatch.totalIncome) || 0) + receivedAmount;
          }
        }

        transaction.update(batchRef, updatePayload);

        let txId = '';
        let creditTxId = '';
        const partyTag = effectivePartyName ? ` (${effectivePartyName})` : '';

        if (needAccount) {
          const txRef = doc(collection(db, 'transactions'));
          txId = txRef.id;
          const isIncome = eventType === 'SALE';
          const cashAmt = isIncome ? receivedAmount : amount;

          if (!resolvedAccountId) {
            accRef = doc(collection(db, 'bankAccounts'));
            transaction.set(accRef, {
              farmId,
              name: eventForm.paymentMethod === 'CASH' ? 'Cash' : eventForm.paymentMethod === 'BANK' ? 'Bank' : 'Wallet',
              type: eventForm.paymentMethod,
              accountNumber: '',
              bankName: '',
              initialBalance: 0,
              currentBalance: isIncome ? cashAmt : -cashAmt,
              status: 'ACTIVE',
              createdAt: Date.now(),
            });
            resolvedAccountId = accRef.id;
          } else if (accDoc && accDoc.exists()) {
            const delta = isIncome ? cashAmt : -cashAmt;
            transaction.update(accRef, {
              currentBalance: (Number(accDoc.data().currentBalance) || 0) + delta,
            });
          }

          transaction.set(txRef, {
            farmId,
            type: isIncome ? 'INCOME' : 'EXPENSE',
            amount: cashAmt,
            category: isIncome ? 'Livestock Sale' : 'Livestock Purchase',
            subCategory: spLabel,
            partyId: effectivePartyId,
            batchId: eventTargetBatch.id,
            accountId: resolvedAccountId,
            paymentMethod: eventForm.paymentMethod,
            partyBalanceEffect: 'NONE',
            dateBS: eventForm.dateBS,
            notes: `${isIncome ? 'Sale' : 'Added Stock'}${partyTag}: ${currentBatch.batchName} (${qty} pcs)${
              isIncome && remainingAmount > 0 ? ` [Paid: Rs. ${receivedAmount}, Due: Rs. ${remainingAmount}]` : ''
            }${eventForm.notes.trim() ? ` - ${eventForm.notes.trim()}` : ''}`,
            createdAt: Date.now(),
            createdBy: 'user',
          });
        }

        if (creditTxDue > 0 && effectivePartyId) {
          if (!willCreateInlineBuyer && partyDoc && partyDoc.exists()) {
            const curPending = Number(partyDoc.data().pendingBalance) || 0;
            transaction.update(partyRef, {
              pendingBalance: curPending + creditTxDue,
              ...(!partyDoc.data().balanceCategory
                ? { balanceCategory: 'Livestock Sale', balanceSubCategory: spLabel }
                : {}),
            });
          }

          const creditTxRef = doc(collection(db, 'transactions'));
          if (!txId) {
            txId = creditTxRef.id;
          } else {
            creditTxId = creditTxRef.id;
          }

          transaction.set(creditTxRef, {
            farmId,
            type: 'INCOME',
            amount: creditTxDue,
            category: 'Livestock Sale',
            subCategory: spLabel,
            partyId: effectivePartyId,
            batchId: eventTargetBatch.id,
            accountId: null,
            paymentMethod: 'CREDIT',
            partyBalanceEffect: 'ADD_DUE',
            dateBS: eventForm.dateBS,
            notes: `Sale (Credit Due)${partyTag}: ${currentBatch.batchName} (${qty} pcs)${
              eventForm.notes.trim() ? ` - ${eventForm.notes.trim()}` : ''
            }`,
            createdAt: Date.now() + 1,
            createdBy: 'user',
          });
        } else if (creditOnlyDue > 0 && !willCreateInlineBuyer && partyDoc && partyDoc.exists()) {
          const curPending = Number(partyDoc.data().pendingBalance) || 0;
          transaction.update(partyRef, {
            pendingBalance: curPending + creditOnlyDue,
            ...(!partyDoc.data().balanceCategory
              ? {
                  balanceCategory: eventType === 'SALE' ? 'Livestock Sale' : 'Livestock Purchase',
                  balanceSubCategory: spLabel,
                }
              : {}),
          });
        }

        const logRef = doc(collection(db, 'livestockLogs'));
        transaction.set(logRef, {
          farmId,
          batchId: eventTargetBatch.id,
          batchName: currentBatch.batchName,
          species: currentBatch.species,
          eventType,
          quantity: qty,
          dateBS: eventForm.dateBS,
          partyId: effectivePartyId,
          partyName: effectivePartyName,
          amount,
          ...(eventType === 'SALE'
            ? {
                receivedAmount,
                remainingAmount,
              }
            : {}),
          notes:
            eventForm.notes.trim() ||
            (creditOnlyDue > 0 ? (language === 'ne' ? 'उधारो' : 'Credit') : ''),
          transactionId: txId,
          ...(creditTxId ? { creditTransactionId: creditTxId } : {}),
          ...(creditOnlyDue > 0
            ? { creditOnlyPartyId: effectivePartyId, creditOnlyAmount: creditOnlyDue }
            : {}),
          createdAt: Date.now(),
        });
      });

      setEventTargetBatch(null);
    } catch (err: any) {
      console.error('Error recording livestock event:', err);
      setEventError(err?.message || (language === 'ne' ? 'दर्ता गर्न समस्या भयो।' : 'Failed to save record.'));
    } finally {
      setIsSavingEvent(false);
    }
  };

  // Revert a log entry cleanly from History modal
  const handleRevertLog = async (log: LivestockLog) => {
    if (!historyBatch || revertingLogId || log.eventType === 'INITIAL') return;
    setRevertingLogId(log.id);
    try {
      await runTransaction(db, async (transaction) => {
        const batchRef = doc(db, 'batches', historyBatch.id);
        const batchSnap = await transaction.get(batchRef);

        const txIdsToRevert = [log.transactionId, log.creditTransactionId].filter(
          (id): id is string => Boolean(id)
        );
        const txDetails: Array<{
          txSnap: any;
          accSnap: any;
          partySnap: any;
        }> = [];

        for (const tid of txIdsToRevert) {
          const txSnap = await transaction.get(doc(db, 'transactions', tid));
          let accSnap: any = null;
          let partySnap: any = null;
          if (txSnap.exists()) {
            const txData = txSnap.data() as Transaction;
            if (txData.accountId && txData.paymentMethod !== 'CREDIT') {
              accSnap = await transaction.get(doc(db, 'bankAccounts', txData.accountId));
            }
            if (txData.partyId && getTxPartyDelta(txData) !== 0) {
              partySnap = await transaction.get(doc(db, 'parties', txData.partyId));
            }
          }
          txDetails.push({ txSnap, accSnap, partySnap });
        }

        let creditOnlyPartySnap: any = null;
        const creditOnlyPartyId = ((log as any).creditOnlyPartyId as string | undefined) || '';
        const rawCreditOnlyAmount = (log as any).creditOnlyAmount;
        const creditOnlyAmount = !creditOnlyPartyId
          ? 0
          : rawCreditOnlyAmount !== undefined
          ? Math.max(0, Number(rawCreditOnlyAmount) || 0)
          : log.remainingAmount && log.remainingAmount > 0
          ? Number(log.remainingAmount) || 0
          : Number(log.amount) || 0;
        if (creditOnlyPartyId && creditOnlyAmount > 0) {
          creditOnlyPartySnap = await transaction.get(doc(db, 'parties', creditOnlyPartyId));
        }

        if (batchSnap.exists()) {
          const bd = batchSnap.data() as Batch;
          const updates: Record<string, any> = {};
          const logAmt = Number(log.amount) || 0;
          const oldReceived =
            log.eventType === 'SALE'
              ? log.receivedAmount !== undefined
                ? Math.max(0, Number(log.receivedAmount) || 0)
                : log.remainingAmount !== undefined
                ? Math.max(0, logAmt - (Number(log.remainingAmount) || 0))
                : logAmt
              : logAmt;
          if (log.eventType === 'MORTALITY') {
            updates.deadCount = Math.max(0, (Number(bd.deadCount) || 0) - log.quantity);
          } else if (log.eventType === 'ADDITION') {
            updates.addedCount = Math.max(0, (Number(bd.addedCount) || 0) - log.quantity);
            if (logAmt > 0) {
              updates.totalExpense = Math.max(0, (Number(bd.totalExpense) || 0) - logAmt);
              if (!log.transactionId) {
                updates.purchaseTotalCost = Math.max(0, (Number(bd.purchaseTotalCost) || 0) - logAmt);
              }
            }
          } else if (log.eventType === 'SALE') {
            updates.soldCount = Math.max(0, (Number(bd.soldCount) || 0) - log.quantity);
            if (oldReceived > 0) {
              updates.totalIncome = Math.max(0, (Number(bd.totalIncome) || 0) - oldReceived);
            }
          }
          transaction.update(batchRef, updates);
        }

        for (const { txSnap, accSnap, partySnap } of txDetails) {
          if (txSnap && txSnap.exists()) {
            const txData = txSnap.data() as Transaction;
            const txAmt = Number(txData.amount) || 0;
            if (accSnap && accSnap.exists()) {
              const isInflow = txData.type === 'INCOME' || txData.type === 'CAPITAL_INFLOW';
              const revertAmt = isInflow ? -txAmt : txAmt;
              transaction.update(accSnap.ref, {
                currentBalance: (Number(accSnap.data().currentBalance) || 0) + revertAmt,
              });
            }
            if (partySnap && partySnap.exists()) {
              const delta = getTxPartyDelta(txData);
              if (delta !== 0) {
                transaction.update(partySnap.ref, {
                  pendingBalance: (Number(partySnap.data().pendingBalance) || 0) - delta,
                });
              }
            }
            transaction.delete(txSnap.ref);
          }
        }

        if (creditOnlyPartySnap && creditOnlyPartySnap.exists() && creditOnlyAmount > 0) {
          transaction.update(creditOnlyPartySnap.ref, {
            pendingBalance: (Number(creditOnlyPartySnap.data().pendingBalance) || 0) - creditOnlyAmount,
          });
        }

        transaction.delete(doc(db, 'livestockLogs', log.id));
      });
    } catch (err) {
      console.error('Failed to revert log:', err);
    } finally {
      setRevertingLogId(null);
    }
  };

  // Edit a log entry atomically from History modal
  const handleSaveEditLog = async (log: LivestockLog, edited: EditLivestockLogPayload) => {
    if (!farmId || !historyBatch) return;

    const newQty = Number(edited.quantity);
    const minQty = log.eventType === 'INITIAL' ? 0 : 1;
    if (isNaN(newQty) || newQty < minQty) {
      throw new Error(
        language === 'ne'
          ? `कृपया ${minQty} वा सोभन्दा बढी संख्या लेख्नुहोस्।`
          : `Quantity must be at least ${minQty}.`
      );
    }

    const newAmount = Math.max(0, Number(edited.amount) || 0);
    const newReceived = log.eventType === 'SALE' ? Math.max(0, Number(edited.receivedAmount) || 0) : newAmount;
    if (log.eventType === 'SALE' && newReceived > newAmount) {
      throw new Error(
        language === 'ne'
          ? 'प्राप्त रकम जम्मा बिक्री रकमभन्दा बढी हुन सक्दैन।'
          : 'Received amount cannot exceed Total Sale Amount.'
      );
    }
    const newRemaining = log.eventType === 'SALE' ? Math.max(0, newAmount - newReceived) : 0;

    const selectedParty = edited.partyId ? parties.find((p) => p.id === edited.partyId) : undefined;
    const resolvedPartyName = selectedParty ? selectedParty.name : edited.partyName.trim();

    await runTransaction(db, async (transaction) => {
      const batchRef = doc(db, 'batches', historyBatch.id);
      const batchSnap = await transaction.get(batchRef);
      if (!batchSnap.exists()) throw new Error('Batch not found');
      const currentBatch = batchSnap.data() as Batch;

      const oldQty = Number(log.quantity) || 0;
      const qtyDelta = newQty - oldQty;
      const currentAlive =
        (Number(currentBatch.initialCount) || 0) +
        (Number(currentBatch.addedCount) || 0) -
        (Number(currentBatch.deadCount) || 0) -
        (Number(currentBatch.soldCount) || 0);

      if (log.eventType === 'MORTALITY' || log.eventType === 'SALE') {
        if (currentAlive - qtyDelta < 0) {
          throw new Error(
            language === 'ne'
              ? 'सच्याइएको संख्या हाल जिउँदो मौजदातभन्दा बढी भयो।'
              : 'Updated quantity exceeds currently alive stock.'
          );
        }
      } else if (currentAlive + qtyDelta < 0) {
        throw new Error(
          language === 'ne'
            ? 'खरिद/थप संख्या पहिले नै मृत्यु र बिक्री भएको संख्याभन्दा कम हुन सक्दैन।'
            : 'Updated quantity cannot be less than already dead and sold stock.'
        );
      }

      // READS PHASE: read all existing transactions, accounts, and parties before any writes
      const oldTxIds = [log.transactionId, log.creditTransactionId].filter(
        (id): id is string => Boolean(id)
      );
      const oldTxSnaps = [];
      for (const tid of oldTxIds) {
        oldTxSnaps.push(await transaction.get(doc(db, 'transactions', tid)));
      }

      const hasLinkedTx = oldTxSnaps.some((s) => s.exists());
      const shouldSyncLedger =
        hasLinkedTx || (log.eventType === 'SALE' && Boolean(edited.syncToLedger));
      const accIdsToRead = new Set<string>();
      const partyIdsToRead = new Set<string>();

      for (const s of oldTxSnaps) {
        if (!s.exists()) continue;
        const d = s.data() as Transaction;
        if (d.accountId && d.paymentMethod !== 'CREDIT') accIdsToRead.add(d.accountId);
        if (d.partyId && getTxPartyDelta(d) !== 0) partyIdsToRead.add(d.partyId);
      }

      const oldCreditOnlyPartyId = ((log as any).creditOnlyPartyId as string | undefined) || '';
      const rawOldCreditOnlyAmount = (log as any).creditOnlyAmount;
      const oldCreditOnlyAmount = !oldCreditOnlyPartyId
        ? 0
        : rawOldCreditOnlyAmount !== undefined
        ? Math.max(0, Number(rawOldCreditOnlyAmount) || 0)
        : log.remainingAmount && log.remainingAmount > 0
        ? Number(log.remainingAmount) || 0
        : Number(log.amount) || 0;
      if (oldCreditOnlyPartyId) partyIdsToRead.add(oldCreditOnlyPartyId);

      const needNewPaidTx =
        shouldSyncLedger &&
        ((log.eventType === 'SALE' && newReceived > 0) ||
          ((log.eventType === 'ADDITION' || log.eventType === 'INITIAL') && newAmount > 0));

      let targetAccountId = '';
      if (needNewPaidTx) {
        const activeList = accounts.filter((a) => a.status !== 'INACTIVE');
        const match =
          (edited.accountId
            ? activeList.find((a) => a.id === edited.accountId && a.type === edited.paymentMethod)
            : null) ||
          activeList.find((a) => a.type === edited.paymentMethod) ||
          accounts.find((a) => a.type === edited.paymentMethod);
        if (match) {
          targetAccountId = match.id;
          accIdsToRead.add(match.id);
        }
      }

      if (edited.partyId && ((shouldSyncLedger && log.eventType === 'SALE' && newRemaining > 0) || oldCreditOnlyPartyId)) {
        partyIdsToRead.add(edited.partyId);
      }

      const accMap = new Map<string, { ref: any; balance: number; dirty: boolean }>();
      for (const aid of accIdsToRead) {
        const ref = doc(db, 'bankAccounts', aid);
        const snap = await transaction.get(ref);
        if (snap.exists()) {
          accMap.set(aid, { ref, balance: Number(snap.data().currentBalance) || 0, dirty: false });
        }
      }

      const partyMap = new Map<string, { ref: any; pending: number; data: any; dirty: boolean }>();
      for (const pid of partyIdsToRead) {
        const ref = doc(db, 'parties', pid);
        const snap = await transaction.get(ref);
        if (snap.exists()) {
          partyMap.set(pid, {
            ref,
            pending: Number(snap.data().pendingBalance) || 0,
            data: snap.data(),
            dirty: false,
          });
        }
      }

      // WRITES PHASE
      const oldAmt = Number(log.amount) || 0;
      const oldReceived =
        log.eventType === 'SALE'
          ? log.receivedAmount !== undefined
            ? Math.max(0, Number(log.receivedAmount) || 0)
            : log.remainingAmount !== undefined
            ? Math.max(0, oldAmt - (Number(log.remainingAmount) || 0))
            : oldAmt
          : oldAmt;
      const amtDelta = newAmount - oldAmt;
      const receivedDelta = newReceived - oldReceived;
      const batchUpdates: Record<string, any> = {};

      if (log.eventType === 'MORTALITY') {
        batchUpdates.deadCount = Math.max(0, (Number(currentBatch.deadCount) || 0) + qtyDelta);
      } else if (log.eventType === 'SALE') {
        batchUpdates.soldCount = Math.max(0, (Number(currentBatch.soldCount) || 0) + qtyDelta);
        batchUpdates.totalIncome = Math.max(0, (Number(currentBatch.totalIncome) || 0) + receivedDelta);
      } else if (log.eventType === 'ADDITION') {
        batchUpdates.addedCount = Math.max(0, (Number(currentBatch.addedCount) || 0) + qtyDelta);
        batchUpdates.totalExpense = Math.max(0, (Number(currentBatch.totalExpense) || 0) + amtDelta);
        if (!hasLinkedTx) {
          batchUpdates.purchaseTotalCost = Math.max(0, (Number(currentBatch.purchaseTotalCost) || 0) + amtDelta);
        }
      } else if (log.eventType === 'INITIAL') {
        batchUpdates.initialCount = newQty;
        batchUpdates.startDateBS = edited.dateBS;
        batchUpdates.supplierId = edited.partyId || '';
        batchUpdates.supplierName = resolvedPartyName;
        batchUpdates.purchaseTotalCost = newAmount;
        batchUpdates.unitPrice =
          newQty > 0 && newAmount > 0 ? Math.round((newAmount / newQty) * 100) / 100 : 0;
        batchUpdates.totalExpense = Math.max(0, (Number(currentBatch.totalExpense) || 0) + amtDelta);
        if (edited.notes) {
          batchUpdates.notes = edited.notes;
        }
      }
      transaction.update(batchRef, batchUpdates);

      const spLabel = getSpeciesMeta(SPECIES_LIST, currentBatch.species).labelEn;
      let nextTxId = '';
      let nextCreditTxId = '';
      let nextCreditOnlyPartyId = oldCreditOnlyPartyId || '';
      let nextCreditOnlyAmount = oldCreditOnlyAmount;

      if (shouldSyncLedger) {
        // Revert any previous creditOnly due before creating fresh ledger transactions
        if (oldCreditOnlyPartyId && oldCreditOnlyAmount > 0) {
          const oldEntry = partyMap.get(oldCreditOnlyPartyId);
          if (oldEntry) {
            oldEntry.pending -= oldCreditOnlyAmount;
            oldEntry.dirty = true;
          }
          nextCreditOnlyPartyId = '';
          nextCreditOnlyAmount = 0;
        }

        for (const s of oldTxSnaps) {
          if (!s.exists()) continue;
          const txData = s.data() as Transaction;
          const txAmt = Number(txData.amount) || 0;
          if (txData.accountId && txData.paymentMethod !== 'CREDIT') {
            const entry = accMap.get(txData.accountId);
            if (entry) {
              const isInflow = txData.type === 'INCOME' || txData.type === 'CAPITAL_INFLOW';
              entry.balance += isInflow ? -txAmt : txAmt;
              entry.dirty = true;
            }
          }
          if (txData.partyId) {
            const delta = getTxPartyDelta(txData);
            if (delta !== 0) {
              const pEntry = partyMap.get(txData.partyId);
              if (pEntry) {
                pEntry.pending -= delta;
                pEntry.dirty = true;
              }
            }
          }
          transaction.delete(s.ref);
        }

        if (log.eventType === 'SALE') {
          if (newReceived > 0) {
            const paidTxRef = doc(collection(db, 'transactions'));
            nextTxId = paidTxRef.id;
            let resolvedAccId = targetAccountId;
            if (!resolvedAccId) {
              const newAccRef = doc(collection(db, 'bankAccounts'));
              transaction.set(newAccRef, {
                farmId,
                name:
                  edited.paymentMethod === 'CASH'
                    ? 'Cash'
                    : edited.paymentMethod === 'BANK'
                    ? 'Bank'
                    : 'Wallet',
                type: edited.paymentMethod,
                accountNumber: '',
                bankName: '',
                initialBalance: 0,
                currentBalance: newReceived,
                status: 'ACTIVE',
                createdAt: Date.now(),
              });
              resolvedAccId = newAccRef.id;
            } else {
              const entry = accMap.get(resolvedAccId);
              if (entry) {
                entry.balance += newReceived;
                entry.dirty = true;
              }
            }

            transaction.set(paidTxRef, {
              farmId,
              type: 'INCOME',
              amount: newReceived,
              category: 'Livestock Sale',
              subCategory: spLabel,
              partyId: edited.partyId || '',
              batchId: historyBatch.id,
              accountId: resolvedAccId,
              paymentMethod: edited.paymentMethod,
              partyBalanceEffect: 'NONE',
              dateBS: edited.dateBS,
              notes: `Sale: ${currentBatch.batchName} (${newQty} pcs)${
                newRemaining > 0 ? ` [Paid: Rs. ${newReceived}, Due: Rs. ${newRemaining}]` : ''
              }${edited.notes ? ` - ${edited.notes}` : ''}`,
              createdAt: log.createdAt || Date.now(),
              createdBy: 'user',
            });
          }

          if (newRemaining > 0 && edited.partyId) {
            const pEntry = partyMap.get(edited.partyId);
            if (pEntry) {
              pEntry.pending += newRemaining;
              pEntry.dirty = true;
            }
            const creditTxRef = doc(collection(db, 'transactions'));
            if (!nextTxId) {
              nextTxId = creditTxRef.id;
            } else {
              nextCreditTxId = creditTxRef.id;
            }
            transaction.set(creditTxRef, {
              farmId,
              type: 'INCOME',
              amount: newRemaining,
              category: 'Livestock Sale',
              subCategory: spLabel,
              partyId: edited.partyId,
              batchId: historyBatch.id,
              accountId: null,
              paymentMethod: 'CREDIT',
              partyBalanceEffect: 'ADD_DUE',
              dateBS: edited.dateBS,
              notes: `Sale (Credit Due): ${currentBatch.batchName} (${newQty} pcs)${
                edited.notes ? ` - ${edited.notes}` : ''
              }`,
              createdAt: (log.createdAt || Date.now()) + 1,
              createdBy: 'user',
            });
          }
        } else if ((log.eventType === 'ADDITION' || log.eventType === 'INITIAL') && newAmount > 0) {
          const expTxRef = doc(collection(db, 'transactions'));
          nextTxId = expTxRef.id;
          let resolvedAccId = targetAccountId;
          if (!resolvedAccId) {
            const newAccRef = doc(collection(db, 'bankAccounts'));
            transaction.set(newAccRef, {
              farmId,
              name:
                edited.paymentMethod === 'CASH'
                  ? 'Cash'
                  : edited.paymentMethod === 'BANK'
                  ? 'Bank'
                  : 'Wallet',
              type: edited.paymentMethod,
              accountNumber: '',
              bankName: '',
              initialBalance: 0,
              currentBalance: -newAmount,
              status: 'ACTIVE',
              createdAt: Date.now(),
            });
            resolvedAccId = newAccRef.id;
          } else {
            const entry = accMap.get(resolvedAccId);
            if (entry) {
              entry.balance -= newAmount;
              entry.dirty = true;
            }
          }

          transaction.set(expTxRef, {
            farmId,
            type: 'EXPENSE',
            amount: newAmount,
            category: 'Livestock Purchase',
            subCategory: spLabel,
            partyId: edited.partyId || '',
            batchId: historyBatch.id,
            accountId: resolvedAccId,
            paymentMethod: edited.paymentMethod,
            partyBalanceEffect: 'NONE',
            dateBS: edited.dateBS,
            notes:
              log.eventType === 'INITIAL'
                ? `[Batch Purchase] ${currentBatch.batchName} (${newQty} pcs)${edited.notes ? ` - ${edited.notes}` : ''}`
                : `Added Stock: ${currentBatch.batchName} (${newQty} pcs)${edited.notes ? ` - ${edited.notes}` : ''}`,
            createdAt: log.createdAt || Date.now(),
            createdBy: 'user',
          });
        }
      } else if (oldCreditOnlyPartyId) {
        const oldEntry = partyMap.get(oldCreditOnlyPartyId);
        if (oldEntry && oldCreditOnlyAmount > 0) {
          oldEntry.pending -= oldCreditOnlyAmount;
          oldEntry.dirty = true;
        }
        const newDue =
          log.eventType === 'SALE'
            ? newRemaining > 0
              ? newRemaining
              : newReceived === 0
              ? newAmount
              : 0
            : newAmount;
        if (edited.partyId && newDue > 0) {
          const targetEntry = partyMap.get(edited.partyId);
          if (targetEntry) {
            targetEntry.pending += newDue;
            targetEntry.dirty = true;
          }
          nextCreditOnlyPartyId = edited.partyId;
          nextCreditOnlyAmount = newDue;
        } else {
          nextCreditOnlyPartyId = '';
          nextCreditOnlyAmount = 0;
        }
      }

      accMap.forEach((entry) => {
        if (entry.dirty) {
          transaction.update(entry.ref, { currentBalance: entry.balance });
        }
      });

      partyMap.forEach((entry, pid) => {
        if (entry.dirty) {
          const shouldEnrichCat =
            log.eventType === 'SALE' && pid === edited.partyId && newRemaining > 0 && !entry.data.balanceCategory;
          transaction.update(entry.ref, {
            pendingBalance: entry.pending,
            ...(shouldEnrichCat
              ? { balanceCategory: 'Livestock Sale', balanceSubCategory: spLabel }
              : {}),
          });
        }
      });

      transaction.update(doc(db, 'livestockLogs', log.id), {
        quantity: newQty,
        dateBS: edited.dateBS,
        partyId: edited.partyId || '',
        partyName: resolvedPartyName,
        amount: newAmount,
        notes: edited.notes,
        ...(log.eventType === 'SALE'
          ? {
              receivedAmount: newReceived,
              remainingAmount: newRemaining,
            }
          : {}),
        ...(shouldSyncLedger
          ? {
              transactionId: nextTxId,
              creditTransactionId: nextCreditTxId,
              ...(oldCreditOnlyPartyId
                ? { creditOnlyPartyId: '', creditOnlyAmount: 0 }
                : {}),
            }
          : {}),
        ...(!shouldSyncLedger && oldCreditOnlyPartyId
          ? {
              creditOnlyPartyId: nextCreditOnlyPartyId,
              creditOnlyAmount: nextCreditOnlyAmount,
            }
          : {}),
      });
    });
  };

  // Atomically sync an existing unlinked SALE log into Transactions, Account balance & Buyer Khata
  const handleSyncSaleLog = async (
    log: LivestockLog,
    paymentMethod: 'CASH' | 'BANK' | 'WALLET',
    accountId: string
  ) => {
    if (!farmId || log.eventType !== 'SALE') return;

    await runTransaction(db, async (transaction) => {
      const logRef = doc(db, 'livestockLogs', log.id);
      const logSnap = await transaction.get(logRef);
      if (!logSnap.exists()) throw new Error('Sale log not found');
      const liveLog = logSnap.data() as LivestockLog & {
        creditOnlyPartyId?: string;
        creditOnlyAmount?: number;
      };

      const existingPaidRef = liveLog.transactionId
        ? doc(db, 'transactions', liveLog.transactionId)
        : null;
      const existingCreditRef = liveLog.creditTransactionId
        ? doc(db, 'transactions', liveLog.creditTransactionId)
        : null;
      const existingPaidSnap = existingPaidRef ? await transaction.get(existingPaidRef) : null;
      const existingCreditSnap = existingCreditRef ? await transaction.get(existingCreditRef) : null;

      if (existingPaidSnap?.exists() || existingCreditSnap?.exists()) {
        return; // Already synced — idempotent guard
      }

      const batchRef = doc(db, 'batches', liveLog.batchId);
      const batchSnap = await transaction.get(batchRef);
      const batchData = batchSnap.exists() ? (batchSnap.data() as Batch) : null;
      const spLabel = getSpeciesMeta(SPECIES_LIST, batchData?.species || liveLog.species).labelEn;

      const totalAmt = Math.max(0, Number(liveLog.amount) || 0);
      if (totalAmt <= 0) return;

      const receivedAmt =
        liveLog.receivedAmount !== undefined
          ? Math.max(0, Math.min(totalAmt, Number(liveLog.receivedAmount) || 0))
          : liveLog.remainingAmount !== undefined
          ? Math.max(0, totalAmt - (Number(liveLog.remainingAmount) || 0))
          : totalAmt;
      const remainingAmt = Math.max(0, totalAmt - receivedAmt);

      const resolvedBuyer = liveLog.partyId
        ? parties.find((p) => p.id === liveLog.partyId)
        : undefined;
      const buyerName = resolvedBuyer?.name || liveLog.partyName || '';
      const partyTag = buyerName ? ` (${buyerName})` : '';

      // Duplicate guard: if an unclaimed matching INCOME transaction already exists, link it instead of creating a duplicate
      const alreadyClaimedTxIds = new Set<string>();
      logs.forEach((l) => {
        if (l.id === log.id) return;
        if (l.transactionId) alreadyClaimedTxIds.add(l.transactionId);
        if (l.creditTransactionId) alreadyClaimedTxIds.add(l.creditTransactionId);
      });
      const existingMatch = findMatchingTransactionForSaleLog(
        { id: log.id, ...liveLog },
        transactions,
        alreadyClaimedTxIds,
        buyerName
      );
      if (existingMatch) {
        const matchRef = doc(db, 'transactions', existingMatch.id);
        const matchSnap = await transaction.get(matchRef);
        if (matchSnap.exists()) {
          if (!matchSnap.data().batchId && liveLog.batchId) {
            transaction.update(matchRef, { batchId: liveLog.batchId });
          }
          transaction.update(logRef, {
            transactionId: existingMatch.id,
            receivedAmount: receivedAmt,
            remainingAmount: remainingAmt,
            creditOnlyPartyId: '',
            creditOnlyAmount: 0,
          });
          return;
        }
      }

      let accRef: any = null;
      let accSnap: any = null;
      let resolvedAccId = '';
      if (receivedAmt > 0) {
        const activeList = accounts.filter((a) => a.status !== 'INACTIVE');
        const match =
          (accountId ? activeList.find((a) => a.id === accountId) : null) ||
          activeList.find((a) => a.type === paymentMethod) ||
          accounts.find((a) => a.type === paymentMethod);
        if (match) {
          resolvedAccId = match.id;
          accRef = doc(db, 'bankAccounts', match.id);
          accSnap = await transaction.get(accRef);
        }
      }

      const oldCreditOnlyPartyId = liveLog.creditOnlyPartyId || '';
      const rawOldCreditOnlyAmount = liveLog.creditOnlyAmount;
      const oldCreditOnlyAmount = !oldCreditOnlyPartyId
        ? 0
        : rawOldCreditOnlyAmount !== undefined
        ? Math.max(0, Number(rawOldCreditOnlyAmount) || 0)
        : liveLog.remainingAmount && liveLog.remainingAmount > 0
        ? Number(liveLog.remainingAmount) || 0
        : Number(liveLog.amount) || 0;
      const needPartyDueAdd = remainingAmt > 0 && Boolean(liveLog.partyId);

      const syncPartyIds = new Set<string>();
      if (needPartyDueAdd && liveLog.partyId) syncPartyIds.add(liveLog.partyId);
      if (oldCreditOnlyPartyId && oldCreditOnlyAmount > 0) syncPartyIds.add(oldCreditOnlyPartyId);

      const syncPartyMap = new Map<string, { ref: any; pending: number; data: any }>();
      for (const pid of syncPartyIds) {
        const ref = doc(db, 'parties', pid);
        const snap = await transaction.get(ref);
        if (snap.exists()) {
          syncPartyMap.set(pid, {
            ref,
            pending: Number(snap.data().pendingBalance) || 0,
            data: snap.data(),
          });
        }
      }

      // WRITES
      let txId = '';
      let creditTxId = '';

      if (receivedAmt > 0) {
        const paidTxRef = doc(collection(db, 'transactions'));
        txId = paidTxRef.id;

        if (!resolvedAccId) {
          accRef = doc(collection(db, 'bankAccounts'));
          transaction.set(accRef, {
            farmId,
            name:
              paymentMethod === 'CASH'
                ? 'Cash'
                : paymentMethod === 'BANK'
                ? 'Bank'
                : 'Wallet',
            type: paymentMethod,
            accountNumber: '',
            bankName: '',
            initialBalance: 0,
            currentBalance: receivedAmt,
            status: 'ACTIVE',
            createdAt: Date.now(),
          });
          resolvedAccId = accRef.id;
        } else if (accSnap && accSnap.exists()) {
          transaction.update(accRef, {
            currentBalance: (Number(accSnap.data().currentBalance) || 0) + receivedAmt,
          });
        }

        transaction.set(paidTxRef, {
          farmId,
          type: 'INCOME',
          amount: receivedAmt,
          category: 'Livestock Sale',
          subCategory: spLabel,
          partyId: liveLog.partyId || '',
          batchId: liveLog.batchId,
          accountId: resolvedAccId,
          paymentMethod,
          partyBalanceEffect: 'NONE',
          dateBS: liveLog.dateBS,
          notes: `Sale${partyTag}: ${liveLog.batchName} (${liveLog.quantity} pcs)${
            remainingAmt > 0 ? ` [Paid: Rs. ${receivedAmt}, Due: Rs. ${remainingAmt}]` : ''
          }${liveLog.notes ? ` - ${liveLog.notes}` : ''}`,
          createdAt: liveLog.createdAt || Date.now(),
          createdBy: 'user',
        });
      }

      // Revert any previously stored creditOnly due (even when remainingAmt === 0 or buyer changed)
      const dirtyPartyIds = new Set<string>();
      if (oldCreditOnlyPartyId && oldCreditOnlyAmount > 0) {
        const oldEntry = syncPartyMap.get(oldCreditOnlyPartyId);
        if (oldEntry) {
          oldEntry.pending -= oldCreditOnlyAmount;
          dirtyPartyIds.add(oldCreditOnlyPartyId);
        }
      }

      if (needPartyDueAdd && liveLog.partyId) {
        const targetEntry = syncPartyMap.get(liveLog.partyId);
        if (targetEntry) {
          targetEntry.pending += remainingAmt;
          dirtyPartyIds.add(liveLog.partyId);
        }

        const creditTxRef = doc(collection(db, 'transactions'));
        if (!txId) txId = creditTxRef.id;
        else creditTxId = creditTxRef.id;

        transaction.set(creditTxRef, {
          farmId,
          type: 'INCOME',
          amount: remainingAmt,
          category: 'Livestock Sale',
          subCategory: spLabel,
          partyId: liveLog.partyId,
          batchId: liveLog.batchId,
          accountId: null,
          paymentMethod: 'CREDIT',
          partyBalanceEffect: 'ADD_DUE',
          dateBS: liveLog.dateBS,
          notes: `Sale (Credit Due)${partyTag}: ${liveLog.batchName} (${liveLog.quantity} pcs)${
            liveLog.notes ? ` - ${liveLog.notes}` : ''
          }`,
          createdAt: (liveLog.createdAt || Date.now()) + 1,
          createdBy: 'user',
        });
      }

      dirtyPartyIds.forEach((pid) => {
        const entry = syncPartyMap.get(pid);
        if (!entry) return;
        const shouldEnrichCat =
          needPartyDueAdd && pid === liveLog.partyId && !entry.data.balanceCategory;
        transaction.update(entry.ref, {
          pendingBalance: entry.pending,
          ...(shouldEnrichCat
            ? { balanceCategory: 'Livestock Sale', balanceSubCategory: spLabel }
            : {}),
        });
      });

      transaction.update(logRef, {
        receivedAmount: receivedAmt,
        remainingAmount: remainingAmt,
        transactionId: txId,
        creditTransactionId: creditTxId,
        creditOnlyPartyId: '',
        creditOnlyAmount: 0,
      });
    });
  };

  const handleSyncAllUnlinkedSales = async (
    logsToSync: LivestockLog[],
    paymentMethod: 'CASH' | 'BANK' | 'WALLET',
    accountId: string
  ) => {
    for (const log of logsToSync) {
      await handleSyncSaleLog(log, paymentMethod, accountId);
    }
  };

  const handleToggleStatus = async (b: Batch) => {
    const nextStatus = b.status === 'ACTIVE' ? 'COMPLETED' : 'ACTIVE';
    await updateDoc(doc(db, 'batches', b.id), { status: nextStatus });
  };

  const handleConfirmDeleteBatch = async () => {
    if (!deleteTargetBatch || isDeletingBatch) return;
    setIsDeletingBatch(true);
    try {
      const batchLogs = logs.filter((l) => l.batchId === deleteTargetBatch.id);
      const CHUNK_SIZE = 450;
      for (let i = 0; i < batchLogs.length; i += CHUNK_SIZE) {
        const chunk = batchLogs.slice(i, i + CHUNK_SIZE);
        const wb = writeBatch(db);
        chunk.forEach((l) => wb.delete(doc(db, 'livestockLogs', l.id)));
        if (i + CHUNK_SIZE >= batchLogs.length) {
          wb.delete(doc(db, 'batches', deleteTargetBatch.id));
        }
        await wb.commit();
      }
      if (batchLogs.length === 0) {
        const wb = writeBatch(db);
        wb.delete(doc(db, 'batches', deleteTargetBatch.id));
        await wb.commit();
      }
      if (historyBatch?.id === deleteTargetBatch.id) {
        setHistoryBatch(null);
      }
      setDeleteTargetBatch(null);
    } catch (err) {
      console.error('Failed to delete batch:', err);
    } finally {
      setIsDeletingBatch(false);
    }
  };

  // Sync historyBatch state when batches update
  const activeHistoryBatch = historyBatch
    ? batches.find((b) => b.id === historyBatch.id) || historyBatch
    : null;
  const activeHistoryLogs = activeHistoryBatch
    ? logs.filter((l) => l.batchId === activeHistoryBatch.id)
    : [];

  const mortalityQuickReasons =
    language === 'ne'
      ? ['रोग / बिमारी', 'चिसो / मौसम', 'दाना / पानी', 'दुर्घटना / अन्य']
      : ['Disease / Illness', 'Cold / Weather', 'Feed / Water', 'Accident / Other'];

  return (
    <div className="space-y-6 pb-20 lg:pb-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-stone-800 tracking-tight flex items-center gap-2.5">
            <span className="p-2 rounded-xl bg-emerald-100 text-emerald-700">
              <Bird size={22} />
            </span>
            <span>{t.livestockBatches || 'Livestock & Batches'}</span>
          </h1>
          <p className="text-stone-500 text-sm mt-1">
            {t.livestockSubtitle || 'Track suppliers, purchased counts, mortality, sales & live stock'}
          </p>
        </div>

        <button
          onClick={openAddBatchModal}
          className="w-full sm:w-auto flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2.5 rounded-xl font-semibold shadow-sm transition-colors"
        >
          <Plus size={18} />
          <span>{t.addLivestockBatch || 'Add Livestock Batch'}</span>
        </button>
      </div>

      {/* 4-Card KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-stone-200 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-stone-500 mb-2">
            <span>{t.currentAlive || 'Currently Alive'}</span>
            <HeartPulse size={18} className="text-emerald-600" />
          </div>
          <div className="text-2xl font-extrabold text-emerald-700 tabular-nums">
            {summaryStats.totalAlive.toLocaleString()}
          </div>
          <div className="text-xs text-stone-500 mt-1.5 leading-relaxed">
            {SPECIES_LIST.filter((s) => (summaryStats.aliveBySpecies[s.id] || 0) > 0)
              .map((s) => `${language === 'ne' ? s.labelNe.split('/')[0].trim() : s.labelEn.split('/')[0].trim()}: ${summaryStats.aliveBySpecies[s.id]}`)
              .join(' · ') || (language === 'ne' ? 'अहिले कुनै ब्याच छैन' : 'No active stock yet')}
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-stone-200 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-stone-500 mb-2">
            <span>
              {t.initialQuantity || 'Purchased'} + {t.addedQuantity || 'Added'}
            </span>
            <Layers size={18} className="text-sky-600" />
          </div>
          <div className="text-2xl font-extrabold text-stone-800 tabular-nums">
            {summaryStats.totalPurchasedAndAdded.toLocaleString()}
          </div>
          <div className="text-xs text-stone-500 mt-1.5">
            {batches.length} {language === 'ne' ? 'जम्मा ब्याचहरू' : 'total batches'}
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-stone-200 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-stone-500 mb-2">
            <span>{t.mortalityDead || 'Total Mortality'}</span>
            <Skull size={18} className="text-rose-600" />
          </div>
          <div className="text-2xl font-extrabold text-rose-600 tabular-nums">
            {summaryStats.totalDead.toLocaleString()}
          </div>
          <div className="text-xs text-stone-500 mt-1.5 tabular-nums">
            {t.mortalityRate || 'Mortality %'}: {summaryStats.overallMortalityPct}%
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-stone-200 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-stone-500 mb-2">
            <span>{t.soldQuantity || 'Sold'}</span>
            <ShoppingBag size={18} className="text-indigo-600" />
          </div>
          <div className="text-2xl font-extrabold text-indigo-700 tabular-nums">
            {summaryStats.totalSold.toLocaleString()}
          </div>
          <div className="text-xs text-stone-500 mt-1.5 tabular-nums">
            {language === 'ne' ? 'बिक्री आम्दानी: ' : 'Sales Income: '}Rs. {summaryStats.totalSaleIncome.toLocaleString()}
          </div>
        </div>
      </div>

      {/* Species Filter + Search Bar */}
      <div className="bg-white p-4 rounded-2xl border border-stone-200 shadow-xs space-y-3">
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setSpeciesFilter('ALL')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
              speciesFilter === 'ALL'
                ? 'bg-emerald-600 text-white border-emerald-600'
                : 'bg-stone-50 text-stone-600 border-stone-200 hover:bg-stone-100'
            }`}
          >
            {language === 'ne' ? 'सबै' : 'All'} ({summaryStats.totalAlive})
          </button>
          {SPECIES_LIST.map((sp) => {
            const count = summaryStats.aliveBySpecies[sp.id] || 0;
            const active = speciesFilter === sp.id;
            return (
              <button
                key={sp.id}
                onClick={() => setSpeciesFilter(sp.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors flex items-center gap-1.5 ${
                  active
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                }`}
              >
                {sp.id === 'FISH' ? <Fish size={13} /> : <Bird size={13} />}
                <span>{language === 'ne' ? sp.labelNe : sp.labelEn}</span>
                <span className={`tabular-nums ${active ? 'text-emerald-100' : 'text-stone-400'}`}>({count})</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-stone-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                language === 'ne'
                  ? 'ब्याच नाम वा आपूर्तिकर्ताको नामले खोज्नुहोस्...'
                  : 'Search by batch name or supplier name...'
              }
              className="w-full pl-9 pr-4 py-2 bg-stone-50 border border-stone-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as any)}
            className="px-3.5 py-2 bg-stone-50 border border-stone-200 rounded-xl text-sm font-semibold text-stone-700 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
          >
            <option value="ALL">{language === 'ne' ? 'सबै स्थिति' : 'All Status'}</option>
            <option value="ACTIVE">{t.active || 'Active'}</option>
            <option value="COMPLETED">{t.completed || 'Completed'}</option>
          </select>
        </div>
      </div>

      {/* Main Bordered Table */}
      <LivestockBatchTable
        language={language}
        t={t}
        loading={loading}
        filteredBatches={filteredBatches}
        getSpeciesLabel={getSpeciesLabel}
        getSupplierDisplay={getSupplierDisplay}
        getBatchFinancials={computeBatchFinancials}
        formatDate={formatDate}
        formatNumber={formatNumber}
        formatCurrency={formatCurrency}
        onAddBatch={openAddBatchModal}
        onOpenEvent={openEventModal}
        onViewHistory={(b) => setHistoryBatch(b)}
        onEditBatch={openEditBatchModal}
        onDeleteBatch={(b) => setDeleteTargetBatch(b)}
      />

      {/* Modal 1: Add / Edit Livestock Batch */}
      <LivestockBatchModal
        isOpen={isBatchModalOpen}
        onClose={() => setIsBatchModalOpen(false)}
        editingBatch={editingBatch}
        batchForm={batchForm}
        setBatchForm={setBatchForm}
        batchError={batchError}
        isSavingBatch={isSavingBatch}
        speciesList={SPECIES_LIST}
        batches={batches}
        suppliers={suppliers}
        onNumberChange={handleBatchNumberChange}
        onSave={handleSaveBatch}
        language={language}
        t={t}
      />

      {/* Modal 2: Quick Event (MORTALITY / ADDITION / SALE) */}
      <LivestockEventModal
        eventTargetBatch={eventTargetBatch}
        eventType={eventType}
        eventForm={eventForm}
        setEventForm={setEventForm}
        eventError={eventError}
        isSavingEvent={isSavingEvent}
        buyers={buyers}
        suppliers={suppliers}
        accounts={accounts}
        mortalityQuickReasons={mortalityQuickReasons}
        onQuickAddBuyer={handleQuickAddBuyer}
        onQuickAddAccount={handleQuickAddAccount}
        onClose={() => setEventTargetBatch(null)}
        onSave={handleSaveEvent}
        language={language}
        t={t}
      />

      {/* Modals 3 & 4: Batch History Ledger & Delete Confirmation */}
      <LivestockHistoryModal
        activeHistoryBatch={activeHistoryBatch}
        activeHistoryLogs={activeHistoryLogs}
        parties={parties}
        buyers={buyers}
        suppliers={suppliers}
        accounts={accounts}
        mortalityQuickReasons={mortalityQuickReasons}
        revertingLogId={revertingLogId}
        onCloseHistory={() => setHistoryBatch(null)}
        onToggleStatus={handleToggleStatus}
        onRevertLog={handleRevertLog}
        onSaveEditLog={handleSaveEditLog}
        onSyncSaleLog={handleSyncSaleLog}
        onSyncAllUnlinkedSales={handleSyncAllUnlinkedSales}
        deleteTargetBatch={deleteTargetBatch}
        setDeleteTargetBatch={setDeleteTargetBatch}
        isDeletingBatch={isDeletingBatch}
        onConfirmDeleteBatch={handleConfirmDeleteBatch}
        getSpeciesLabel={getSpeciesLabel}
        getSupplierDisplay={getSupplierDisplay}
        getBatchFinancials={computeBatchFinancials}
        allTransactions={transactions}
        effectiveSalePayments={saleReconciliation.byLogId}
        autoMatchedTxIds={saleReconciliation.matchedDirectTxIdByLogId}
        formatDate={formatDate}
        formatCurrency={formatCurrency}
        language={language}
        t={t}
      />
    </div>
  );
}
