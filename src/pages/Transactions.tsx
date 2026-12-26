import React from 'react';
import { useState, useRef, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAppStore } from '../store';
import { translations } from '../lib/translations';
import NepaliDate from 'nepali-datetime';
import { Plus, UploadCloud, ArrowUpDown, Search } from 'lucide-react';
import { collection, onSnapshot, query, where, doc, addDoc, runTransaction, getDocs } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { Transaction, Category, Party, Partner, Batch, BankAccount } from '../types';
import { sortTransactionsDesc, sortTransactionsAsc } from '../lib/nepaliDateHelper';
import { uploadReceiptFile } from '../lib/receiptUpload';
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
import { useFormatters } from '../hooks/useFormatters';
import { normalizeItemLots, addLotToInventory } from '../lib/inventoryLotHelper';
import {
  getTxPartyDelta,
  getTxPartyAdvanceDelta,
  getSupplierNetDelta,
  splitSupplierNet,
  isNonCashPaymentMethod,
  deleteTransactionAtomically,
} from '../lib/firestoreAtomic';
import {
  getPartyOrPartnerInfo as resolvePartyOrPartnerInfo,
  getPartyOrPartnerName,
  getTransactionDisplayCategory,
  getTransactionDisplayNotes,
} from '../lib/transactionDisplay';
import TransactionTable from '../components/transactions/TransactionTable';
import TransactionFormModal, { TransactionFormState } from '../components/transactions/TransactionFormModal';
import TransactionPreviewModal from '../components/transactions/TransactionPreviewModal';

export default function Transactions() {
  const { language, farmId } = useAppStore();
  const location = useLocation();
  const navigate = useNavigate();
  const t = translations[language];
  const { formatDate, formatCurrency } = useFormatters();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const billInputRef = useRef<HTMLInputElement>(null);

  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [, setCategories] = useState<Category[]>([]);
  const [parties, setParties] = useState<Party[]>([]);
  const [partners, setPartners] = useState<Partner[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [accounts, setAccounts] = useState<BankAccount[]>([]);

  const [activeTab, setActiveTab] = useState<'ALL' | 'EXPENSE' | 'INCOME' | 'CAPITAL_INFLOW'>('ALL');
  const [sortMode, setSortMode] = useState<'LATEST_FIRST' | 'OLDEST_FIRST' | 'AMOUNT_HIGH' | 'AMOUNT_LOW'>('LATEST_FIRST');
  const [searchQuery, setSearchQuery] = useState('');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [ocrNotice, setOcrNotice] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingOldWasCredit, setEditingOldWasCredit] = useState(false);
  const [applyPartyBalance, setApplyPartyBalance] = useState(true);

  const [previewTx, setPreviewTx] = useState<Transaction | null>(null);
  const [pendingReceiptFile, setPendingReceiptFile] = useState<File | null>(null);
  const [pendingReceiptPreview, setPendingReceiptPreview] = useState<string | null>(null);
  const [existingReceiptUrl, setExistingReceiptUrl] = useState<string | null>(null);
  const [existingReceiptName, setExistingReceiptName] = useState<string | null>(null);
  const [existingReceiptType, setExistingReceiptType] = useState<string | null>(null);
  const [existingGalleryItemId, setExistingGalleryItemId] = useState<string | null>(null);
  const [receiptRemoved, setReceiptRemoved] = useState(false);
  const [isSavingTx, setIsSavingTx] = useState(false);
  const [billPreviewModal, setBillPreviewModal] = useState<{ url: string; name?: string; type?: string } | null>(null);

  const initialForm: TransactionFormState = {
    type: 'EXPENSE',
    amount: '',
    category: '',
    subCategory: '',
    partyId: '',
    batchId: '',
    accountId: '',
    dateBS: new NepaliDate().format('YYYY MMMM DD'),
    paymentMethod: 'CASH',
    notes: '',
    addToInventory: false,
    inventoryItemName: '',
    quantity: '',
    unit: 'kg',
    unitPrice: '',
  };
  const [formData, setFormData] = useState<TransactionFormState>(initialForm);

  useEffect(() => {
    if (!farmId) return;

    const unsubTxs = onSnapshot(query(collection(db, 'transactions'), where('farmId', '==', farmId)), snap => {
      const data: Transaction[] = [];
      snap.forEach(d => data.push({ id: d.id, ...d.data() } as Transaction));
      data.sort(sortTransactionsDesc);
      setTransactions(data);
    }, (err) => console.warn(err));

    const unsubCats = onSnapshot(query(collection(db, 'categories'), where('farmId', '==', farmId)), snap => {
      const data: Category[] = [];
      snap.forEach(d => data.push({ id: d.id, ...d.data() } as Category));
      setCategories(data);
    }, (err) => console.warn(err));

    const unsubParties = onSnapshot(query(collection(db, 'parties'), where('farmId', '==', farmId)), snap => {
      const data: Party[] = [];
      snap.forEach(d => data.push({ id: d.id, ...d.data() } as Party));
      setParties(data);
    }, (err) => console.warn(err));

    const unsubPartners = onSnapshot(query(collection(db, 'partners'), where('farmId', '==', farmId)), snap => {
      const data: Partner[] = [];
      snap.forEach(d => data.push({ id: d.id, ...d.data() } as Partner));
      setPartners(data);
    }, (err) => console.warn(err));

    const unsubBatches = onSnapshot(query(collection(db, 'batches'), where('farmId', '==', farmId)), snap => {
      const data: Batch[] = [];
      snap.forEach(d => data.push({ id: d.id, ...d.data() } as Batch));
      setBatches(data);
    }, (err) => console.warn(err));

    const unsubAcc = onSnapshot(query(collection(db, 'bankAccounts'), where('farmId', '==', farmId)), snap => {
      const data: BankAccount[] = [];
      snap.forEach(d => data.push({ id: d.id, ...d.data() } as BankAccount));
      setAccounts(data);
    }, (err) => console.warn(err));

    return () => { unsubTxs(); unsubCats(); unsubParties(); unsubPartners(); unsubBatches(); unsubAcc(); };
  }, [farmId]);

  useEffect(() => {
    const state = location.state as { editTransaction?: Transaction } | null;
    if (state?.editTransaction) {
      openEdit(state.editTransaction);
      navigate(location.pathname, { replace: true, state: {} });
    }
  }, [location.state]);

  const resetReceiptStates = () => {
    setPendingReceiptFile(null);
    setPendingReceiptPreview(null);
    setExistingReceiptUrl(null);
    setExistingReceiptName(null);
    setExistingReceiptType(null);
    setExistingGalleryItemId(null);
    setReceiptRemoved(false);
  };

  const attachReceiptFile = (file: File) => {
    setPendingReceiptFile(file);
    setReceiptRemoved(false);
    if (file.type.startsWith('image/')) {
      const reader = new FileReader();
      reader.onloadend = () => setPendingReceiptPreview(reader.result as string);
      reader.readAsDataURL(file);
    } else if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
      setPendingReceiptPreview('PDF_PREVIEW');
    } else {
      setPendingReceiptPreview(null);
    }
  };

  const handleBillFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      attachReceiptFile(file);
    }
    if (billInputRef.current) billInputRef.current.value = '';
  };

  const handleCameraBillCapture = async () => {
    try {
      const photo = await Camera.getPhoto({
        quality: 85,
        allowEditing: false,
        resultType: CameraResultType.DataUrl,
        source: CameraSource.Prompt,
      });
      if (photo?.dataUrl) {
        const fileName = `bill_${Date.now()}.${photo.format || 'jpg'}`;
        const res = await fetch(photo.dataUrl);
        const blob = await res.blob();
        const file = new File([blob], fileName, { type: `image/${photo.format || 'jpeg'}` });
        attachReceiptFile(file);
      }
    } catch (err: any) {
      if (err?.message && !err.message.includes('User cancelled')) {
        console.warn('Camera capture cancelled/error:', err);
      }
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    attachReceiptFile(file);
    setParsing(true);
    setOcrNotice(null);
    setIsModalOpen(true);
    const fd = new FormData();
    fd.append('receipt', file);

    try {
      const response = await fetch('/api/ai/parse-receipt', {
        method: 'POST',
        body: fd,
      });
      const data = await response.json();
      if (!response.ok || data.error || data.unavailable) {
        setOcrNotice(data.message || data.error || 'Failed to parse receipt image. Please enter details manually.');
      } else if (data) {
        setFormData(prev => ({
          ...prev,
          amount: data.amount?.toString() || prev.amount,
          category: data.category || prev.category,
          subCategory: data.subCategory || prev.subCategory,
          type: data.type || prev.type,
          dateBS: data.dateBS || prev.dateBS,
        }));
      }
    } catch {
      setOcrNotice('Receipt scanner unavailable. Please enter details manually.');
    } finally {
      setParsing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const getPartyOrPartnerInfo = (tx: Transaction) =>
    resolvePartyOrPartnerInfo(tx, parties, partners, language);

  const getPartyName = (id?: string) => getPartyOrPartnerName(id, parties, partners);

  const getDisplayCategory = (tx: Transaction) => getTransactionDisplayCategory(tx, parties);

  const getDisplayNotes = (tx: Transaction) => getTransactionDisplayNotes(tx, parties);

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

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!farmId || isSavingTx) return;
    setIsSavingTx(true);

    const amt = Number(formData.amount);
    const hasSelectedParty = Boolean(formData.partyId && parties.some(p => p.id === formData.partyId));
    const selectedPartyObj = hasSelectedParty ? parties.find(p => p.id === formData.partyId) : undefined;
    const hasPositivePending = (Number(selectedPartyObj?.pendingBalance) || 0) > 0;
    const existingEditingTx = editingId ? transactions.find(t => t.id === editingId) : undefined;
    const isEditingSupplierAdvance =
      existingEditingTx?.partyBalanceEffect === 'SUPPLIER_ADVANCE_ADD' ||
      existingEditingTx?.partyBalanceEffect === 'SUPPLIER_ADVANCE_SETTLE';
    const partyBalanceEffect:
      | 'ADD_DUE'
      | 'REDUCE_DUE'
      | 'NONE'
      | 'SUPPLIER_ADVANCE_ADD'
      | 'SUPPLIER_ADVANCE_SETTLE' = !hasSelectedParty
      ? 'NONE'
      : formData.paymentMethod === 'ADVANCE' && selectedPartyObj?.type === 'SUPPLIER'
      ? 'SUPPLIER_ADVANCE_SETTLE'
      : isEditingSupplierAdvance && !isNonCashPaymentMethod(formData.paymentMethod) && existingEditingTx?.partyBalanceEffect
      ? existingEditingTx.partyBalanceEffect
      : formData.paymentMethod === 'CREDIT'
      ? 'ADD_DUE'
      : applyPartyBalance && (hasPositivePending || selectedPartyObj?.type === 'SUPPLIER' || Boolean(editingId))
      ? 'REDUCE_DUE'
      : 'NONE';

    const txDocId = editingId || doc(collection(db, 'transactions')).id;
    const resolvedNotes =
      formData.notes.trim() ||
      (selectedPartyObj?.balanceReason ? selectedPartyObj.balanceReason : '');

    const payload: Record<string, any> = {
      ...formData,
      notes: resolvedNotes,
      amount: amt,
      partyBalanceEffect,
      farmId,
      createdBy: 'user',
    };

    try {
      let pendingGalleryData: Record<string, any> | null = null;
      let targetGalleryId = existingGalleryItemId || '';

      if (pendingReceiptFile) {
        const uploaded = await uploadReceiptFile(farmId, pendingReceiptFile);
        const vendorName = formData.partyId ? getPartyName(formData.partyId) : '';
        const titleBase = formData.subCategory || formData.category || (formData.type === 'INCOME' ? 'Income Bill' : 'Expense Bill');
        const galleryTitle = vendorName && vendorName !== '-' ? `${titleBase} - ${vendorName}` : titleBase;

        if (!targetGalleryId) {
          targetGalleryId = doc(collection(db, 'gallery')).id;
        }

        pendingGalleryData = {
          farmId,
          title: galleryTitle,
          category: formData.category || 'General Receipt',
          vendorName: vendorName !== '-' ? vendorName : '',
          dateBS: formData.dateBS,
          amount: amt,
          notes: resolvedNotes,
          fileUrl: uploaded.url,
          fileName: uploaded.fileName,
          fileType: uploaded.fileType,
          fileSize: uploaded.fileSize,
          storagePath: uploaded.storagePath || null,
          transactionId: txDocId,
          createdAt: Date.now(),
        };

        payload.receiptUrl = uploaded.url;
        payload.receiptName = uploaded.fileName;
        payload.receiptType = uploaded.fileType;
        payload.receiptStoragePath = uploaded.storagePath || '';
        payload.galleryItemId = targetGalleryId;
      } else if (receiptRemoved) {
        payload.receiptUrl = '';
        payload.receiptName = '';
        payload.receiptType = '';
        payload.receiptStoragePath = '';
        payload.galleryItemId = '';
      } else if (existingReceiptUrl) {
        payload.receiptUrl = existingReceiptUrl;
        payload.receiptName = existingReceiptName || '';
        payload.receiptType = existingReceiptType || 'image';
        payload.galleryItemId = existingGalleryItemId || '';
      }

      let matchingInvItem: any = null;
      if (formData.addToInventory && formData.inventoryItemName) {
        const invQuery = query(collection(db, 'inventory'), where('farmId', '==', farmId), where('itemName', '==', formData.inventoryItemName.trim()));
        const snap = await getDocs(invQuery);
        if (!snap.empty) {
          matchingInvItem = { id: snap.docs[0].id, ...snap.docs[0].data() };
        }
      }

      let linkedContribIds: string[] = [];
      if (editingId && formData.type === 'CAPITAL_INFLOW') {
        const contribSnap = await getDocs(
          query(
            collection(db, 'partnerContributions'),
            where('farmId', '==', farmId),
            where('transactionId', '==', editingId)
          )
        );
        linkedContribIds = contribSnap.docs.map((d) => d.id);
      }

      await runTransaction(db, async (transaction) => {
        // --- READS ---
        let oldTx: (Transaction & { contributionId?: string }) | undefined;
        let oldAccDoc: any = null;
        let oldPartyDoc: any = null;
        let oldBatchDoc: any = null;
        let oldPartnerDoc: any = null;
        let oldPartnerRef: any = null;

        if (editingId) {
          const oldTxRef = doc(db, 'transactions', editingId);
          const oldTxSnap = await transaction.get(oldTxRef);
          if (oldTxSnap.exists()) {
            oldTx = { id: oldTxSnap.id, ...oldTxSnap.data() } as Transaction & { contributionId?: string };

            if (oldTx.accountId && !isNonCashPaymentMethod(oldTx.paymentMethod)) {
              const oaRef = doc(db, 'bankAccounts', oldTx.accountId);
              oldAccDoc = await transaction.get(oaRef);
            }
            if (oldTx.partyId && oldTx.type !== 'CAPITAL_INFLOW') {
              const opRef = doc(db, 'parties', oldTx.partyId);
              oldPartyDoc = await transaction.get(opRef);
            }
            if (oldTx.partyId && oldTx.type === 'CAPITAL_INFLOW') {
              oldPartnerRef = doc(db, 'partners', oldTx.partyId);
              oldPartnerDoc = await transaction.get(oldPartnerRef);
            }
            if (oldTx.batchId) {
              const obRef = doc(db, 'batches', oldTx.batchId);
              oldBatchDoc = await transaction.get(obRef);
            }
          }
        }

        const contribIdSet = new Set<string>(linkedContribIds);
        if (oldTx?.contributionId) {
          contribIdSet.add(oldTx.contributionId);
        }
        const contribSnaps = await Promise.all(
          Array.from(contribIdSet).map((cid) =>
            transaction.get(doc(db, 'partnerContributions', cid))
          )
        );

        let resolvedAccountId = '';
        let newAccDoc: any = null;
        let newAccRef: any = null;

        if (!isNonCashPaymentMethod(formData.paymentMethod)) {
          const activeAccounts = accounts.filter(a => a.status !== 'INACTIVE');
          const match =
            (formData.accountId
              ? activeAccounts.find(a => a.id === formData.accountId && a.type === formData.paymentMethod) ||
                accounts.find(a => a.id === formData.accountId && a.type === formData.paymentMethod)
              : undefined) ||
            activeAccounts.find(a => a.type === formData.paymentMethod) ||
            accounts.find(a => a.type === formData.paymentMethod);
          if (match) {
            resolvedAccountId = match.id;
            newAccRef = doc(db, 'bankAccounts', resolvedAccountId);
            if (oldTx?.accountId === resolvedAccountId && oldAccDoc) {
              newAccDoc = oldAccDoc;
            } else {
              newAccDoc = await transaction.get(newAccRef);
            }
          }
        }

        let newPartyDoc: any = null;
        let newPartyRef: any = null;
        if (formData.partyId && formData.type !== 'CAPITAL_INFLOW') {
          newPartyRef = doc(db, 'parties', formData.partyId);
          if (oldTx?.partyId === formData.partyId && oldPartyDoc) {
            newPartyDoc = oldPartyDoc;
          } else {
            newPartyDoc = await transaction.get(newPartyRef);
          }
        }

        let newBatchDoc: any = null;
        let newBatchRef: any = null;
        if (formData.batchId) {
          newBatchRef = doc(db, 'batches', formData.batchId);
          if (oldTx?.batchId === formData.batchId && oldBatchDoc) {
            newBatchDoc = oldBatchDoc;
          } else {
            newBatchDoc = await transaction.get(newBatchRef);
          }
        }

        let existingGallerySnap: any = null;
        let galleryRef: any = null;
        if (pendingGalleryData && targetGalleryId) {
          galleryRef = doc(db, 'gallery', targetGalleryId);
          if (existingGalleryItemId) {
            existingGallerySnap = await transaction.get(galleryRef);
          }
        }

        let invDoc: any = null;
        let invRef: any = null;
        if (formData.addToInventory && formData.inventoryItemName) {
          invRef = matchingInvItem ? doc(db, 'inventory', matchingInvItem.id) : doc(collection(db, 'inventory'));
          if (matchingInvItem) {
            invDoc = await transaction.get(invRef);
          }
        }

        // --- WRITES ---
        if (pendingGalleryData && galleryRef) {
          if (existingGallerySnap && existingGallerySnap.exists()) {
            transaction.update(galleryRef, pendingGalleryData);
          } else {
            transaction.set(galleryRef, pendingGalleryData);
          }
        }

        if (!isNonCashPaymentMethod(formData.paymentMethod) && !resolvedAccountId) {
          newAccRef = doc(collection(db, 'bankAccounts'));
          transaction.set(newAccRef, {
            farmId,
            name: formData.paymentMethod === 'CASH' ? 'Cash' : (formData.paymentMethod === 'BANK' ? 'Bank' : 'Wallet'),
            type: formData.paymentMethod,
            accountNumber: '',
            bankName: '',
            initialBalance: 0,
            currentBalance: 0,
            status: 'ACTIVE',
            createdAt: Date.now()
          });
          resolvedAccountId = newAccRef.id;
          newAccDoc = { exists: () => true, data: () => ({ currentBalance: 0 }) };
        }

        payload.accountId = resolvedAccountId;

        if (editingId && oldTx) {
          const oldAmt = Number(oldTx.amount) || 0;
          const isOldInflow = oldTx.type === 'INCOME' || oldTx.type === 'CAPITAL_INFLOW';
          const revertAccAmt = isOldInflow ? -oldAmt : oldAmt;
          const isNewInflow = formData.type === 'INCOME' || formData.type === 'CAPITAL_INFLOW';
          const applyAccAmt = !isNonCashPaymentMethod(formData.paymentMethod) ? (isNewInflow ? amt : -amt) : 0;

          const oldAccActive = Boolean(oldTx.accountId && !isNonCashPaymentMethod(oldTx.paymentMethod) && oldAccDoc && oldAccDoc.exists());
          const newAccActive = Boolean(resolvedAccountId && !isNonCashPaymentMethod(formData.paymentMethod) && newAccDoc && newAccDoc.exists());

          if (oldAccActive && newAccActive && oldTx.accountId === resolvedAccountId) {
            const curBal = Number(oldAccDoc.data().currentBalance) || 0;
            transaction.update(oldAccDoc.ref, { currentBalance: curBal + revertAccAmt + applyAccAmt });
          } else {
            if (oldAccActive) {
              const curOldBal = Number(oldAccDoc.data().currentBalance) || 0;
              transaction.update(oldAccDoc.ref, { currentBalance: curOldBal + revertAccAmt });
            }
            if (newAccActive) {
              const curNewBal = Number(newAccDoc.data().currentBalance) || 0;
              transaction.update(newAccRef, { currentBalance: curNewBal + applyAccAmt });
            }
          }

          const oldDelta = oldTx.type !== 'CAPITAL_INFLOW' ? getTxPartyDelta(oldTx) : 0;
          const newDelta =
            formData.partyId && formData.type !== 'CAPITAL_INFLOW'
              ? getTxPartyDelta({ amount: amt, paymentMethod: formData.paymentMethod, partyBalanceEffect })
              : 0;

          const oldPartyActive = Boolean(oldTx.partyId && oldPartyDoc && oldPartyDoc.exists());
          const newPartyActive = Boolean(formData.partyId && newPartyDoc && newPartyDoc.exists());

          const oldAdvDelta = oldTx.type !== 'CAPITAL_INFLOW' ? getTxPartyAdvanceDelta(oldTx) : 0;
          const newAdvDelta =
            formData.partyId && formData.type !== 'CAPITAL_INFLOW'
              ? getTxPartyAdvanceDelta({ amount: amt, partyBalanceEffect })
              : 0;

          if (oldPartyActive && newPartyActive && oldTx.partyId === formData.partyId) {
            const pd = oldPartyDoc.data();
            const curPending = Number(pd.pendingBalance) || 0;
            const curAdvance = Number(pd.advanceBalance) || 0;
            if (pd.type === 'SUPPLIER') {
              const oldNetDelta = oldTx.type !== 'CAPITAL_INFLOW' ? getSupplierNetDelta(oldTx) : 0;
              const newNetDelta =
                formData.type !== 'CAPITAL_INFLOW'
                  ? getSupplierNetDelta({ amount: amt, paymentMethod: formData.paymentMethod, partyBalanceEffect })
                  : 0;
              const split = splitSupplierNet((curAdvance - curPending) - oldNetDelta + newNetDelta);
              transaction.update(newPartyRef, {
                pendingBalance: split.pendingBalance,
                advanceBalance: split.advanceBalance,
              });
            } else {
              const updates: Record<string, any> = {
                pendingBalance: Math.max(0, curPending - oldDelta + newDelta),
              };
              if (oldAdvDelta !== newAdvDelta) {
                updates.advanceBalance = Math.max(0, curAdvance - oldAdvDelta + newAdvDelta);
              }
              transaction.update(newPartyRef, updates);
            }
          } else {
            if (oldPartyActive) {
              const opd = oldPartyDoc.data();
              if (opd.type === 'SUPPLIER') {
                const oldNetDelta = oldTx.type !== 'CAPITAL_INFLOW' ? getSupplierNetDelta(oldTx) : 0;
                const split = splitSupplierNet(((Number(opd.advanceBalance) || 0) - (Number(opd.pendingBalance) || 0)) - oldNetDelta);
                transaction.update(oldPartyDoc.ref, {
                  pendingBalance: split.pendingBalance,
                  advanceBalance: split.advanceBalance,
                });
              } else {
                const updates: Record<string, any> = {
                  pendingBalance: Math.max(0, (Number(opd.pendingBalance) || 0) - oldDelta),
                };
                if (oldAdvDelta !== 0) {
                  updates.advanceBalance = Math.max(0, (Number(opd.advanceBalance) || 0) - oldAdvDelta);
                }
                transaction.update(oldPartyDoc.ref, updates);
              }
            }
            if (newPartyActive) {
              const npd = newPartyDoc.data();
              if (npd.type === 'SUPPLIER') {
                const newNetDelta =
                  formData.type !== 'CAPITAL_INFLOW'
                    ? getSupplierNetDelta({ amount: amt, paymentMethod: formData.paymentMethod, partyBalanceEffect })
                    : 0;
                const split = splitSupplierNet(((Number(npd.advanceBalance) || 0) - (Number(npd.pendingBalance) || 0)) + newNetDelta);
                transaction.update(newPartyRef, {
                  pendingBalance: split.pendingBalance,
                  advanceBalance: split.advanceBalance,
                });
              } else {
                const updates: Record<string, any> = {
                  pendingBalance: Math.max(0, (Number(npd.pendingBalance) || 0) + newDelta),
                };
                if (newAdvDelta !== 0) {
                  updates.advanceBalance = Math.max(0, (Number(npd.advanceBalance) || 0) + newAdvDelta);
                }
                transaction.update(newPartyRef, updates);
              }
            }
          }

          const oldBatchActive = Boolean(oldTx.batchId && oldBatchDoc && oldBatchDoc.exists());
          const newBatchActive = Boolean(formData.batchId && newBatchDoc && newBatchDoc.exists());

          if (oldBatchActive && newBatchActive && oldTx.batchId === formData.batchId) {
            const bd = oldBatchDoc.data();
            let nextExp = Number(bd.totalExpense) || 0;
            let nextInc = Number(bd.totalIncome) || 0;
            if (oldTx.type === 'EXPENSE') nextExp -= oldAmt;
            else if (oldTx.type === 'INCOME') nextInc -= oldAmt;
            if (formData.type === 'EXPENSE') nextExp += amt;
            else if (formData.type === 'INCOME') nextInc += amt;
            transaction.update(newBatchRef, {
              totalExpense: Math.max(0, nextExp),
              totalIncome: Math.max(0, nextInc),
            });
          } else {
            if (oldBatchActive) {
              const obd = oldBatchDoc.data();
              if (oldTx.type === 'EXPENSE') {
                transaction.update(oldBatchDoc.ref, {
                  totalExpense: Math.max(0, (Number(obd.totalExpense) || 0) - oldAmt),
                });
              } else if (oldTx.type === 'INCOME') {
                transaction.update(oldBatchDoc.ref, {
                  totalIncome: Math.max(0, (Number(obd.totalIncome) || 0) - oldAmt),
                });
              }
            }
            if (newBatchActive) {
              const nbd = newBatchDoc.data();
              if (formData.type === 'EXPENSE') {
                transaction.update(newBatchRef, {
                  totalExpense: Math.max(0, (Number(nbd.totalExpense) || 0) + amt),
                });
              } else if (formData.type === 'INCOME') {
                transaction.update(newBatchRef, {
                  totalIncome: Math.max(0, (Number(nbd.totalIncome) || 0) + amt),
                });
              }
            }
          }

          if (oldTx.type === 'CAPITAL_INFLOW' && oldPartnerRef && oldPartnerDoc && oldPartnerDoc.exists()) {
            const curInv = Number(oldPartnerDoc.data().investmentAmount) || 0;
            const nextInv =
              formData.type === 'CAPITAL_INFLOW'
                ? Math.max(0, curInv - oldAmt + amt)
                : Math.max(0, curInv - oldAmt);
            transaction.update(oldPartnerRef, { investmentAmount: nextInv });
          }
          contribSnaps.forEach((cSnap) => {
            if (!cSnap.exists()) return;
            if (formData.type === 'CAPITAL_INFLOW') {
              transaction.update(cSnap.ref, {
                amount: amt,
                dateBS: formData.dateBS,
                paymentMethod: formData.paymentMethod,
                targetAccountId: resolvedAccountId,
                notes: resolvedNotes,
                updatedAt: Date.now(),
              });
            } else {
              transaction.delete(cSnap.ref);
            }
          });

          transaction.update(doc(db, 'transactions', editingId), payload);
        } else {
          (payload as any).createdAt = Date.now();
          const newTxRef = doc(db, 'transactions', txDocId);
          transaction.set(newTxRef, payload);

          if (resolvedAccountId && !isNonCashPaymentMethod(formData.paymentMethod) && newAccDoc && newAccDoc.exists()) {
            const isNewInflow = formData.type === 'INCOME' || formData.type === 'CAPITAL_INFLOW';
            const applyAmt = isNewInflow ? amt : -amt;
            const curBal = Number(newAccDoc.data().currentBalance) || 0;
            transaction.update(newAccRef, { currentBalance: curBal + applyAmt });
          }

          if (formData.partyId && formData.type !== 'CAPITAL_INFLOW' && newPartyDoc && newPartyDoc.exists()) {
            const npd = newPartyDoc.data();
            if (npd.type === 'SUPPLIER') {
              const curNet = (Number(npd.advanceBalance) || 0) - (Number(npd.pendingBalance) || 0);
              const newNetDelta = getSupplierNetDelta({ amount: amt, paymentMethod: formData.paymentMethod, partyBalanceEffect });
              const split = splitSupplierNet(curNet + newNetDelta);
              transaction.update(newPartyRef, {
                pendingBalance: split.pendingBalance,
                advanceBalance: split.advanceBalance,
              });
            } else {
              const curPending = Number(npd.pendingBalance) || 0;
              const newDelta = getTxPartyDelta({ amount: amt, paymentMethod: formData.paymentMethod, partyBalanceEffect });
              transaction.update(newPartyRef, { pendingBalance: Math.max(0, curPending + newDelta) });
            }
          }

          if (formData.batchId && newBatchDoc && newBatchDoc.exists()) {
            const nbd = newBatchDoc.data();
            if (formData.type === 'EXPENSE') {
              transaction.update(newBatchRef, {
                totalExpense: Math.max(0, (Number(nbd.totalExpense) || 0) + amt),
              });
            } else if (formData.type === 'INCOME') {
              transaction.update(newBatchRef, {
                totalIncome: Math.max(0, (Number(nbd.totalIncome) || 0) + amt),
              });
            }
          }
        }

        // Inventory Auto-Add logic
        if (formData.addToInventory && formData.inventoryItemName) {
          const qtyNum = Number(formData.quantity) || 0;
          const resolvedUnitPrice = Number(formData.unitPrice) || (qtyNum > 0 ? Math.round((amt / qtyNum) * 100) / 100 : 0);
          const invLogRef = doc(collection(db, 'inventoryLogs'));
          if (invDoc && invDoc.exists()) {
            const existingData = invDoc.data();
            const prevStock = Number(existingData.currentStock) || 0;
            const existingLots = normalizeItemLots(existingData, formData.dateBS);
            const { updatedLots, newLotId, totalQty, totalValue, weightedAvgPrice } = addLotToInventory(
              existingLots,
              qtyNum,
              resolvedUnitPrice,
              formData.dateBS,
              formData.notes?.trim() ? `Transaction: ${formData.notes.trim()}` : 'Added via Transaction'
            );
            transaction.update(invRef, {
              currentStock: totalQty,
              addedStock: (Number(existingData.addedStock) || 0) + qtyNum,
              unitPrice: weightedAvgPrice,
              totalStockValue: totalValue,
              lots: updatedLots,
            });
            if (qtyNum > 0) {
              transaction.set(invLogRef, {
                farmId,
                itemId: invRef.id,
                itemName: formData.inventoryItemName.trim(),
                unit: existingData.unit || formData.unit,
                actionType: 'ADD',
                reasonCategory: 'ADD',
                quantity: qtyNum,
                previousStock: prevStock,
                newStock: totalQty,
                dateBS: formData.dateBS,
                reason: formData.notes?.trim() ? `Transaction: ${formData.notes.trim()}` : 'Added via Transaction',
                unitPrice: resolvedUnitPrice,
                totalValue: Math.round(qtyNum * resolvedUnitPrice * 100) / 100,
                lotId: newLotId,
                transactionId: txDocId,
                createdAt: Date.now(),
              });
            }
          } else {
            const { updatedLots, newLotId, totalValue } = addLotToInventory(
              [],
              qtyNum,
              resolvedUnitPrice,
              formData.dateBS,
              formData.notes?.trim() ? `Transaction: ${formData.notes.trim()}` : 'Initial stock via Transaction'
            );
            transaction.set(invRef, {
              farmId,
              itemName: formData.inventoryItemName.trim(),
              category: formData.category,
              subCategory: formData.subCategory || '',
              currentStock: qtyNum,
              addedStock: 0,
              usedStock: 0,
              damagedLostStock: 0,
              unit: formData.unit,
              unitPrice: resolvedUnitPrice,
              totalStockValue: totalValue,
              lots: updatedLots,
              minThreshold: 10,
              createdAt: Date.now(),
            });
            if (qtyNum > 0) {
              transaction.set(invLogRef, {
                farmId,
                itemId: invRef.id,
                itemName: formData.inventoryItemName.trim(),
                unit: formData.unit,
                actionType: 'ADD',
                reasonCategory: 'INITIAL',
                quantity: qtyNum,
                previousStock: 0,
                newStock: qtyNum,
                dateBS: formData.dateBS,
                reason: formData.notes?.trim() ? `Transaction: ${formData.notes.trim()}` : 'Initial stock via Transaction',
                unitPrice: resolvedUnitPrice,
                totalValue,
                lotId: newLotId,
                transactionId: txDocId,
                createdAt: Date.now(),
              });
            }
          }
        }
      });

      setIsModalOpen(false);
      setEditingId(null);
      setEditingOldWasCredit(false);
      setApplyPartyBalance(true);
      setFormData(initialForm);
      resetReceiptStates();
    } catch (err) {
      console.error("Save failed", err);
      alert(t.error || "Save failed. Please try again.");
    } finally {
      setIsSavingTx(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!farmId) return;
    if (window.confirm(t.deleteConfirmation)) {
      try {
        await deleteTransactionAtomically(farmId, id);
      } catch (err: any) {
        console.error("Delete failed", err);
        alert(err?.message || t.error || "Delete failed. Please try again.");
      }
    }
  };

  const openEdit = (tx: Transaction) => {
    setEditingId(tx.id);
    setEditingOldWasCredit(tx.paymentMethod === 'CREDIT');
    if (tx.partyBalanceEffect === 'REDUCE_DUE') {
      setApplyPartyBalance(true);
    } else if (tx.partyBalanceEffect === 'NONE') {
      setApplyPartyBalance(false);
    } else {
      setApplyPartyBalance(tx.paymentMethod !== 'CREDIT');
    }
    setPendingReceiptFile(null);
    setPendingReceiptPreview(null);
    setExistingReceiptUrl(tx.receiptUrl || null);
    setExistingReceiptName(tx.receiptName || null);
    setExistingReceiptType(tx.receiptType || null);
    setExistingGalleryItemId(tx.galleryItemId || null);
    setReceiptRemoved(false);
    setFormData({
      ...initialForm,
      type: tx.type,
      amount: tx.amount.toString(),
      category: tx.category,
      subCategory: tx.subCategory || '',
      partyId: tx.partyId || '',
      batchId: tx.batchId || '',
      accountId: tx.accountId || '',
      dateBS: tx.dateBS,
      paymentMethod: tx.paymentMethod || 'CASH',
      notes: tx.notes || '',
    });
    setIsModalOpen(true);
  };

  const filteredTransactions = transactions
    .filter(tx => {
      if (activeTab !== 'ALL' && tx.type !== activeTab) return false;
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase().trim();
      const partyInfo = getPartyOrPartnerInfo(tx);
      const partyName = partyInfo?.name || getPartyName(tx.partyId) || '';
      const categoryName = getDisplayCategory(tx);
      const notes = getDisplayNotes(tx);
      const date = tx.dateBS || '';
      const amountStr = tx.amount?.toString() || '';
      return (
        categoryName.toLowerCase().includes(q) ||
        partyName.toLowerCase().includes(q) ||
        notes.toLowerCase().includes(q) ||
        date.toLowerCase().includes(q) ||
        amountStr.includes(q)
      );
    })
    .sort((a, b) => {
      if (sortMode === 'LATEST_FIRST') {
        return sortTransactionsDesc(a, b);
      }
      if (sortMode === 'OLDEST_FIRST') {
        return sortTransactionsAsc(a, b);
      }
      if (sortMode === 'AMOUNT_HIGH') {
        return (b.amount || 0) - (a.amount || 0);
      }
      if (sortMode === 'AMOUNT_LOW') {
        return (a.amount || 0) - (b.amount || 0);
      }
      return sortTransactionsDesc(a, b);
    });

  const handleToggleDateSort = () => {
    setSortMode(prev => (prev === 'LATEST_FIRST' ? 'OLDEST_FIRST' : 'LATEST_FIRST'));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-stone-800">{t.transactions}</h1>
          <p className="text-xs text-stone-500 mt-0.5">
            {language === 'ne'
              ? 'कारोबारको पूर्ण विवरण (सबैभन्दा नयाँ मिति अनुसार क्रमबद्ध)'
              : 'Complete transaction ledger (sorted by latest date record)'}
          </p>
        </div>
        <div className="flex space-x-3">
          <div>
            <input type="file" accept="image/*" className="hidden" ref={fileInputRef} onChange={handleFileUpload} />
            <button onClick={() => fileInputRef.current?.click()} className="flex items-center space-x-2 px-4 py-2 bg-stone-100 text-stone-700 rounded-xl hover:bg-stone-200 transition-colors border border-stone-200 shadow-sm">
              <UploadCloud size={18} />
              <span className="font-medium">{t.receiptScanner}</span>
            </button>
          </div>
          <button onClick={() => {
            const defaultCashAcc = accounts.find(a => a.status !== 'INACTIVE' && a.type === 'CASH');
            setFormData({
              ...initialForm,
              type: activeTab === 'ALL' ? 'EXPENSE' : activeTab,
              accountId: defaultCashAcc?.id || '',
            });
            setEditingId(null);
            resetReceiptStates();
            setApplyPartyBalance(true);
            setIsModalOpen(true);
          }} className="flex items-center space-x-2 px-4 py-2 bg-emerald-600 text-white rounded-xl hover:bg-emerald-700 transition-colors shadow-sm">
            <Plus size={18} />
            <span className="font-medium">{t.addTransaction}</span>
          </button>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-3 border-b border-stone-200 pb-2">
        <div className="flex space-x-2 overflow-x-auto">
          <button
            onClick={() => setActiveTab('ALL')}
            className={`px-4 sm:px-6 py-2.5 font-medium text-sm transition-colors relative whitespace-nowrap ${activeTab === 'ALL' ? 'text-blue-700 font-semibold' : 'text-stone-500 hover:text-stone-700'}`}
          >
            {t.all || 'All'}
            {activeTab === 'ALL' && <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-blue-600" />}
          </button>
          <button
            onClick={() => setActiveTab('EXPENSE')}
            className={`px-4 sm:px-6 py-2.5 font-medium text-sm transition-colors relative whitespace-nowrap ${activeTab === 'EXPENSE' ? 'text-rose-700 font-semibold' : 'text-stone-500 hover:text-stone-700'}`}
          >
            {t.expense}
            {activeTab === 'EXPENSE' && <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-rose-600" />}
          </button>
          <button
            onClick={() => setActiveTab('INCOME')}
            className={`px-4 sm:px-6 py-2.5 font-medium text-sm transition-colors relative whitespace-nowrap ${activeTab === 'INCOME' ? 'text-emerald-700 font-semibold' : 'text-stone-500 hover:text-stone-700'}`}
          >
            {t.income}
            {activeTab === 'INCOME' && <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-emerald-600" />}
          </button>
          <button
            onClick={() => setActiveTab('CAPITAL_INFLOW')}
            className={`px-4 sm:px-6 py-2.5 font-medium text-sm transition-colors relative whitespace-nowrap ${activeTab === 'CAPITAL_INFLOW' ? 'text-indigo-700 font-semibold' : 'text-stone-500 hover:text-stone-700'}`}
          >
            {t.capitalInflow || 'Capital / Equity'}
            {activeTab === 'CAPITAL_INFLOW' && <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-indigo-600" />}
          </button>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <div className="relative">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t.searchTransactions || 'Search transactions...'}
              className="w-full sm:w-60 pl-9 pr-7 py-1.5 bg-white border border-stone-200 rounded-xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 shadow-sm"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600 text-xs font-bold"
              >
                ✕
              </button>
            )}
          </div>

          <div className="flex items-center space-x-1.5 bg-white border border-stone-200 rounded-xl px-2.5 py-1.5 shadow-sm">
            <ArrowUpDown size={14} className="text-emerald-600 shrink-0" />
            <span className="text-xs text-stone-500 font-medium whitespace-nowrap hidden lg:inline">{t.sortBy || 'Sort'}:</span>
            <select
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as any)}
              className="bg-transparent text-xs font-semibold text-stone-700 focus:outline-none cursor-pointer"
            >
              <option value="LATEST_FIRST">{t.latestFirst || 'Latest Date First (नयाँ मिति पहिले)'}</option>
              <option value="OLDEST_FIRST">{t.oldestFirst || 'Oldest Date First (पुरानो मिति पहिले)'}</option>
              <option value="AMOUNT_HIGH">{t.amountHighLow || 'Amount: High to Low'}</option>
              <option value="AMOUNT_LOW">{t.amountLowHigh || 'Amount: Low to High'}</option>
            </select>
          </div>
        </div>
      </div>

      <TransactionTable
        t={t}
        language={language}
        filteredTransactions={filteredTransactions}
        sortMode={sortMode}
        onToggleDateSort={handleToggleDateSort}
        getDisplayCategory={getDisplayCategory}
        getDisplayNotes={getDisplayNotes}
        formatDate={formatDate}
        formatCurrency={formatCurrency}
        onPreviewTx={(tx) => setPreviewTx(tx)}
        onPreviewBill={(bill) => setBillPreviewModal(bill)}
        onEdit={openEdit}
        onDelete={handleDelete}
      />

      <TransactionFormModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        parsing={parsing}
        ocrNotice={ocrNotice}
        onClearOcrNotice={() => setOcrNotice(null)}
        editingId={editingId}
        formData={formData}
        setFormData={setFormData}
        isSavingTx={isSavingTx}
        onSubmit={handleSave}
        parties={parties}
        partners={partners}
        batches={batches}
        accounts={accounts}
        onQuickAddAccount={handleQuickAddAccount}
        applyPartyBalance={applyPartyBalance}
        setApplyPartyBalance={setApplyPartyBalance}
        editingOldWasCredit={editingOldWasCredit}
        billInputRef={billInputRef}
        onBillFileChange={handleBillFileChange}
        onCameraBillCapture={handleCameraBillCapture}
        pendingReceiptFile={pendingReceiptFile}
        pendingReceiptPreview={pendingReceiptPreview}
        existingReceiptUrl={existingReceiptUrl}
        existingReceiptName={existingReceiptName}
        existingReceiptType={existingReceiptType}
        receiptRemoved={receiptRemoved}
        onPreviewPendingBill={(bill) => setBillPreviewModal(bill)}
        onRemoveBill={() => {
          setPendingReceiptFile(null);
          setPendingReceiptPreview(null);
          setReceiptRemoved(true);
        }}
        language={language}
        t={t}
      />

      <TransactionPreviewModal
        previewTx={previewTx}
        onClosePreview={() => setPreviewTx(null)}
        onEditFromPreview={openEdit}
        billPreviewModal={billPreviewModal}
        onCloseBillPreview={() => setBillPreviewModal(null)}
        onOpenBillPreview={(bill) => setBillPreviewModal(bill)}
        getDisplayCategory={getDisplayCategory}
        getDisplayNotes={getDisplayNotes}
        getPartyOrPartnerInfo={getPartyOrPartnerInfo}
        formatDate={formatDate}
        formatCurrency={formatCurrency}
        t={t}
      />
    </div>
  );
}
