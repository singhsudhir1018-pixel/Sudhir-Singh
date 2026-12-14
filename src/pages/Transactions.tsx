import React from 'react';
import { useState, useRef, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAppStore } from '../store';
import SearchableCategorySelect from '../components/SearchableCategorySelect';
import { translations } from '../lib/translations';
import NepaliDate from 'nepali-datetime';
import NepaliDatePicker from '../components/NepaliDatePicker';
import { Plus, UploadCloud, Save, X, Edit2, Trash2, ArrowUpDown, ArrowDown, ArrowUp, Search, Paperclip, Camera as CameraIcon, FileText, Eye } from 'lucide-react';
import { collection, onSnapshot, query, where, addDoc, updateDoc, deleteDoc, doc, writeBatch, runTransaction, getDocs } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { Transaction, Category, Party, Partner, Batch, BankAccount } from '../types';
import { sortTransactionsDesc, sortTransactionsAsc } from '../lib/nepaliDateHelper';
import { uploadReceiptFile } from '../lib/receiptUpload';
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
import { useFormatters } from '../hooks/useFormatters';
import { normalizeItemLots, addLotToInventory } from '../lib/inventoryLotHelper';

function getTxPartyDelta(tx: Pick<Transaction, 'amount' | 'paymentMethod' | 'partyBalanceEffect'>): number {
  const amt = Number(tx.amount) || 0;
  if (tx.partyBalanceEffect === 'NONE') return 0;
  if (tx.partyBalanceEffect === 'ADD_DUE') return amt;
  if (tx.partyBalanceEffect === 'REDUCE_DUE') return -amt;
  // Legacy transactions without partyBalanceEffect
  return tx.paymentMethod === 'CREDIT' ? amt : -amt;
}

export default function Transactions() {
  const { language, farmId } = useAppStore();
  const location = useLocation();
  const navigate = useNavigate();
  const t = translations[language];
  const { formatDate, formatCurrency } = useFormatters();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const billInputRef = useRef<HTMLInputElement>(null);

  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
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

  const initialForm = {
    type: 'EXPENSE' as 'INCOME' | 'EXPENSE' | 'CAPITAL_INFLOW',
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
  const [formData, setFormData] = useState(initialForm);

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

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!farmId || isSavingTx) return;
    setIsSavingTx(true);

    const amt = Number(formData.amount);
    const hasSelectedParty = Boolean(formData.partyId && parties.some(p => p.id === formData.partyId));
    const partyBalanceEffect: 'ADD_DUE' | 'REDUCE_DUE' | 'NONE' = !hasSelectedParty
      ? 'NONE'
      : formData.paymentMethod === 'CREDIT'
      ? 'ADD_DUE'
      : applyPartyBalance
      ? 'REDUCE_DUE'
      : 'NONE';

    const txDocId = editingId || doc(collection(db, 'transactions')).id;
    const selectedPartyObj = hasSelectedParty ? parties.find(p => p.id === formData.partyId) : undefined;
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
      if (pendingReceiptFile) {
        const uploaded = await uploadReceiptFile(farmId, pendingReceiptFile);
        const vendorName = formData.partyId ? getPartyName(formData.partyId) : '';
        const titleBase = formData.subCategory || formData.category || (formData.type === 'INCOME' ? 'Income Bill' : 'Expense Bill');
        const galleryTitle = vendorName && vendorName !== '-' ? `${titleBase} - ${vendorName}` : titleBase;

        const galleryData = {
          farmId,
          title: galleryTitle,
          category: formData.category || 'General Receipt',
          vendorName: vendorName !== '-' ? vendorName : '',
          dateBS: formData.dateBS,
          amount: amt,
          notes: formData.notes || '',
          fileUrl: uploaded.url,
          fileName: uploaded.fileName,
          fileType: uploaded.fileType,
          fileSize: uploaded.fileSize,
          storagePath: uploaded.storagePath || null,
          transactionId: txDocId,
          createdAt: Date.now(),
        };

        let galleryId = existingGalleryItemId;
        if (galleryId) {
          await updateDoc(doc(db, 'gallery', galleryId), galleryData);
        } else {
          const gRef = await addDoc(collection(db, 'gallery'), galleryData);
          galleryId = gRef.id;
        }

        payload.receiptUrl = uploaded.url;
        payload.receiptName = uploaded.fileName;
        payload.receiptType = uploaded.fileType;
        payload.receiptStoragePath = uploaded.storagePath || '';
        payload.galleryItemId = galleryId;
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

      await runTransaction(db, async (transaction) => {
        // --- READS ---
        let oldTx: Transaction | undefined;
        let oldAccDoc: any = null;
        let oldPartyDoc: any = null;
        
        if (editingId) {
          const oldTxRef = doc(db, 'transactions', editingId);
          const oldTxSnap = await transaction.get(oldTxRef);
          if (oldTxSnap.exists()) {
             oldTx = { id: oldTxSnap.id, ...oldTxSnap.data() } as Transaction;
             
             if (oldTx.accountId) {
                const oaRef = doc(db, 'bankAccounts', oldTx.accountId);
                oldAccDoc = await transaction.get(oaRef);
             }
             if (oldTx.partyId) {
                const opRef = doc(db, 'parties', oldTx.partyId);
                oldPartyDoc = await transaction.get(opRef);
             }
          }
        }
        
        let resolvedAccountId = '';
        let newAccDoc: any = null;
        let newAccRef: any = null;
        
        if (formData.paymentMethod !== 'CREDIT') {
          const match = accounts.find(a => a.type === formData.paymentMethod);
          if (match) {
            resolvedAccountId = match.id;
            newAccRef = doc(db, 'bankAccounts', resolvedAccountId);
            newAccDoc = await transaction.get(newAccRef);
          }
        }

        let newPartyDoc: any = null;
        let newPartyRef: any = null;
        if (formData.partyId) {
          newPartyRef = doc(db, 'parties', formData.partyId);
          newPartyDoc = await transaction.get(newPartyRef);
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
        if (formData.paymentMethod !== 'CREDIT' && !resolvedAccountId) {
           newAccRef = doc(collection(db, 'bankAccounts'));
           transaction.set(newAccRef, {
              farmId,
              name: formData.paymentMethod === 'CASH' ? 'Cash' : (formData.paymentMethod === 'BANK' ? 'Bank' : 'Wallet'),
              type: formData.paymentMethod,
              accountNumber: '', bankName: '', initialBalance: 0, currentBalance: 0, status: 'ACTIVE', createdAt: Date.now()
           });
           resolvedAccountId = newAccRef.id;
           newAccDoc = { exists: () => true, data: () => ({ currentBalance: 0 }) };
        }

        payload.accountId = resolvedAccountId;

        if (editingId && oldTx) {
            // Revert old account balance
          if (oldAccDoc && oldAccDoc.exists()) {
             const isOldInflow = oldTx.type === 'INCOME' || oldTx.type === 'CAPITAL_INFLOW';
             const revertAmt = isOldInflow ? -oldTx.amount : oldTx.amount;
             transaction.update(oldAccDoc.ref, { currentBalance: oldAccDoc.data().currentBalance + revertAmt });
          }
          
          // Revert old party balance
          if (oldPartyDoc && oldPartyDoc.exists()) {
            const oldDelta = getTxPartyDelta(oldTx);
            const curOldPending = Number(oldPartyDoc.data().pendingBalance) || 0;
            transaction.update(oldPartyDoc.ref, { pendingBalance: curOldPending - oldDelta });
          }
          
          transaction.update(doc(db, 'transactions', editingId), payload);

          // Apply new account balance
          if (resolvedAccountId && formData.paymentMethod !== 'CREDIT') {
             const isNewInflow = formData.type === 'INCOME' || formData.type === 'CAPITAL_INFLOW';
             const applyAmt = isNewInflow ? amt : -amt;
             let finalBal = 0;
             if (oldTx.accountId === resolvedAccountId && oldAccDoc && oldAccDoc.exists()) {
                 const isOldInflow = oldTx.type === 'INCOME' || oldTx.type === 'CAPITAL_INFLOW';
                 const revertAmt = isOldInflow ? -oldTx.amount : oldTx.amount;
                 finalBal = oldAccDoc.data().currentBalance + revertAmt + applyAmt;
                 transaction.update(newAccRef, { currentBalance: finalBal });
             } else if (newAccDoc && newAccDoc.exists()) { 
                 finalBal = newAccDoc.data().currentBalance + applyAmt;
                 transaction.update(newAccRef, { currentBalance: finalBal });
             }
          }
          
          // Apply new party balance
          if (formData.partyId) {
             const newDelta = getTxPartyDelta({ amount: amt, paymentMethod: formData.paymentMethod, partyBalanceEffect });
             if (oldTx.partyId === formData.partyId && oldPartyDoc && oldPartyDoc.exists()) {
                const oldDelta = getTxPartyDelta(oldTx);
                const curPending = Number(oldPartyDoc.data().pendingBalance) || 0;
                transaction.update(newPartyRef, { pendingBalance: curPending - oldDelta + newDelta });
             } else if (newPartyDoc && newPartyDoc.exists()) {
                const curPending = Number(newPartyDoc.data().pendingBalance) || 0;
                transaction.update(newPartyRef, { pendingBalance: curPending + newDelta });
             }
          }
        } else {
          (payload as any).createdAt = Date.now();
          const newTxRef = doc(db, 'transactions', txDocId);
          transaction.set(newTxRef, payload);

          if (resolvedAccountId && formData.paymentMethod !== 'CREDIT' && newAccDoc && newAccDoc.exists()) {
             const isNewInflow = formData.type === 'INCOME' || formData.type === 'CAPITAL_INFLOW';
             const applyAmt = isNewInflow ? amt : -amt;
             transaction.update(newAccRef, { currentBalance: newAccDoc.data().currentBalance + applyAmt });
          }

          if (formData.partyId && newPartyDoc && newPartyDoc.exists()) {
             const curPending = Number(newPartyDoc.data().pendingBalance) || 0;
             const newDelta = getTxPartyDelta({ amount: amt, paymentMethod: formData.paymentMethod, partyBalanceEffect });
             transaction.update(newPartyRef, { pendingBalance: curPending + newDelta });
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
    if (window.confirm(t.deleteConfirmation)) {
      try {
        const tx = transactions.find(t => t.id === id);
        const batch = writeBatch(db);
        
        if (tx && tx.accountId && tx.paymentMethod !== 'CREDIT') {
          const acc = accounts.find(a => a.id === tx.accountId);
          if (acc) {
            const isOldInflow = tx.type === 'INCOME' || tx.type === 'CAPITAL_INFLOW';
            const revertAmt = isOldInflow ? -tx.amount : tx.amount;
            batch.update(doc(db, 'bankAccounts', acc.id), { currentBalance: acc.currentBalance + revertAmt });
          }
        }
        
        if (tx && tx.partyId) {
          const party = parties.find(p => p.id === tx.partyId);
          if (party) {
             const delta = getTxPartyDelta(tx);
             const curPending = Number(party.pendingBalance) || 0;
             batch.update(doc(db, 'parties', party.id), { pendingBalance: curPending - delta });
          }
        }
        
        batch.delete(doc(db, 'transactions', id));
        await batch.commit();
      } catch (err) {
        console.error("Delete failed", err);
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

  const getPartyOrPartnerInfo = (tx: Transaction) => {
    // 1. Direct match by partyId in parties
    if (tx.partyId) {
      const party = parties.find(p => p.id === tx.partyId);
      if (party) {
        return {
          name: party.name,
          badgeLabel: party.type === 'BUYER' ? (language === 'ne' ? 'क्रेता' : 'Buyer') : (language === 'ne' ? 'आपूर्तिकर्ता' : 'Supplier'),
          badgeColor: party.type === 'BUYER' ? 'bg-blue-50 text-blue-700 border-blue-200' : 'bg-amber-50 text-amber-700 border-amber-200',
          isPartner: false,
        };
      }
      // 2. Direct match by partyId in partners
      const partner = partners.find(p => p.id === tx.partyId);
      if (partner) {
        return {
          name: partner.name,
          badgeLabel: language === 'ne' ? 'साझेदार' : 'Partner',
          badgeColor: 'bg-indigo-50 text-indigo-700 border-indigo-200',
          isPartner: true,
        };
      }
    }

    // 3. CAPITAL_INFLOW or category contains partner / capital
    if (tx.type === 'CAPITAL_INFLOW' || tx.category?.toLowerCase().includes('partner') || tx.category?.toLowerCase().includes('capital')) {
      const matchedPartner = partners.find(p => tx.notes?.toLowerCase().includes(p.name.toLowerCase()));
      if (matchedPartner) {
        return {
          name: matchedPartner.name,
          badgeLabel: language === 'ne' ? 'साझेदार' : 'Partner',
          badgeColor: 'bg-indigo-50 text-indigo-700 border-indigo-200',
          isPartner: true,
        };
      }
    }

    // 4. Also check notes for party
    if (tx.notes) {
      const matchedParty = parties.find(p => p.name && tx.notes?.toLowerCase().includes(p.name.toLowerCase()));
      if (matchedParty) {
        return {
          name: matchedParty.name,
          badgeLabel: matchedParty.type === 'BUYER' ? (language === 'ne' ? 'क्रेता' : 'Buyer') : (language === 'ne' ? 'आपूर्तिकर्ता' : 'Supplier'),
          badgeColor: matchedParty.type === 'BUYER' ? 'bg-blue-50 text-blue-700 border-blue-200' : 'bg-amber-50 text-amber-700 border-amber-200',
          isPartner: false,
        };
      }
    }

    return null;
  };

  const getPartyName = (id?: string) => {
    if (!id) return '-';
    const party = parties.find(p => p.id === id);
    if (party) return party.name;
    const partner = partners.find(p => p.id === id);
    if (partner) return partner.name;
    return '-';
  };

  const getDisplayCategory = (tx: Transaction) => {
    const sub = (tx.subCategory || '').trim();
    const cat = (tx.category || '').trim();
    const linkedParty = tx.partyId ? parties.find(p => p.id === tx.partyId) : undefined;
    const isPartySettlementOrNamed =
      sub.toLowerCase() === 'khata settlement' ||
      (linkedParty && sub.toLowerCase() === linkedParty.name.toLowerCase()) ||
      (!sub && cat.toLowerCase().includes('khata settlement'));
    if (isPartySettlementOrNamed) {
      if (linkedParty?.balanceSubCategory || linkedParty?.balanceCategory) {
        return linkedParty.balanceSubCategory || linkedParty.balanceCategory || '';
      }
      const cleanCat = cat.replace(/\s*\/\s*Khata Settlement/gi, '').trim();
      if (cleanCat) return cleanCat;
    }
    return sub || cat;
  };

  const getDisplayNotes = (tx: Transaction) => {
    const raw = (tx.notes || '').trim();
    const isGenericLegacy =
      raw === 'Payment received from party' || raw === 'Payment made to supplier';
    const linkedParty = tx.partyId ? parties.find(p => p.id === tx.partyId) : undefined;
    if (linkedParty?.balanceReason) {
      if (!raw || isGenericLegacy) {
        return linkedParty.balanceReason;
      }
      if (!raw.toLowerCase().includes(linkedParty.balanceReason.toLowerCase())) {
        return `${raw} • ${linkedParty.balanceReason}`;
      }
    }
    return raw;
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
          <button onClick={() => { setFormData({...initialForm, type: activeTab === 'ALL' ? 'EXPENSE' : activeTab}); setEditingId(null); resetReceiptStates(); setApplyPartyBalance(true); setIsModalOpen(true); }} className="flex items-center space-x-2 px-4 py-2 bg-emerald-600 text-white rounded-xl hover:bg-emerald-700 transition-colors shadow-sm">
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

      <div className="bg-white rounded-2xl border border-stone-200 shadow-sm overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[800px] [&_th]:border [&_th]:border-stone-200 [&_td]:border [&_td]:border-stone-200">
          <thead>
            <tr className="bg-stone-50 border-b border-stone-200 text-stone-500 font-medium text-sm">
              <th className="px-2.5 py-3 w-px whitespace-nowrap">{t.sn}</th>
              <th
                className="px-2.5 py-3 w-px whitespace-nowrap cursor-pointer hover:bg-stone-100 transition-colors select-none group"
                onClick={handleToggleDateSort}
                title={language === 'ne' ? 'मिति अनुसार क्रमबद्ध गर्न क्लिक गर्नुहोस्' : 'Click to toggle sort by date'}
              >
                <div className="flex flex-col items-start gap-0.5">
                  <div className="flex items-center space-x-1">
                    <span className="group-hover:text-stone-800 font-semibold">{t.dateBS}</span>
                    <span className="p-0.5 rounded group-hover:bg-stone-200 transition-colors">
                      {sortMode === 'LATEST_FIRST' ? (
                        <ArrowDown size={14} className="text-emerald-600" />
                      ) : sortMode === 'OLDEST_FIRST' ? (
                        <ArrowUp size={14} className="text-blue-600" />
                      ) : (
                        <ArrowUpDown size={13} className="text-stone-400" />
                      )}
                    </span>
                  </div>
                  {sortMode === 'LATEST_FIRST' && (
                    <span className="text-[10px] leading-none font-medium px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap">
                      {language === 'ne' ? 'नयाँ पहिले' : 'Latest'}
                    </span>
                  )}
                  {sortMode === 'OLDEST_FIRST' && (
                    <span className="text-[10px] leading-none font-medium px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 whitespace-nowrap">
                      {language === 'ne' ? 'पुरानो पहिले' : 'Oldest'}
                    </span>
                  )}
                </div>
              </th>
              <th className="p-3 sm:p-4">{t.category}</th>
              <th className="p-3 sm:p-4">{t.notes || (language === 'ne' ? 'कैफियत' : 'Remarks / Notes')}</th>
              <th className="p-3 sm:p-4 text-right whitespace-nowrap">{t.amount}</th>
              <th className="p-3 sm:p-4 text-center w-px whitespace-nowrap">{t.actions}</th>
            </tr>
          </thead>
          <tbody>
            {filteredTransactions.map((tx, index) => {
              const displayCategory = getDisplayCategory(tx);
              const displayNotes = getDisplayNotes(tx);
              return (
              <tr 
                key={tx.id} 
                className="border-b border-stone-100 hover:bg-stone-50 cursor-pointer"
                onDoubleClick={() => setPreviewTx(tx)}
              >
                <td className="px-2.5 py-3 w-px whitespace-nowrap text-center text-stone-600 text-xs sm:text-sm">{index + 1}</td>
                <td className="px-2.5 py-3 w-px whitespace-nowrap text-stone-600 text-xs sm:text-sm">{formatDate(tx.dateBS)}</td>
                <td className="p-4 text-stone-800">
                  {displayCategory}
                </td>
                <td className="p-4 text-stone-700 min-w-[200px] max-w-md whitespace-pre-wrap break-words text-sm">
                  {displayNotes ? displayNotes : <span className="text-stone-400">-</span>}
                </td>
                <td className={`p-4 text-right font-medium ${tx.type === 'INCOME' ? 'text-emerald-600' : tx.type === 'CAPITAL_INFLOW' ? 'text-indigo-600' : 'text-rose-600'}`}>{formatCurrency(tx.amount)}</td>
                <td className="p-4 text-center">
                  <div className="flex justify-center items-center space-x-1.5" onClick={(e) => e.stopPropagation()}>
                    {tx.receiptUrl && (
                      <button
                        onClick={() => setBillPreviewModal({ url: tx.receiptUrl!, name: tx.receiptName, type: tx.receiptType })}
                        className="p-1.5 text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg"
                        title={t.viewBill || 'View Bill'}
                      >
                        <Paperclip size={16} />
                      </button>
                    )}
                    <button onClick={() => openEdit(tx)} className="p-1.5 text-stone-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg">
                      <Edit2 size={16} />
                    </button>
                    <button onClick={() => handleDelete(tx.id)} className="p-1.5 text-stone-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg">
                      <Trash2 size={16} />
                    </button>
                  </div>
                </td>
              </tr>
              );
            })}
            {filteredTransactions.length === 0 && (
              <tr>
                <td colSpan={6} className="p-8 text-center text-stone-500">{t.noData}</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 bg-stone-900/50 flex items-center justify-center p-3 sm:p-4 z-50">
          <div className="bg-white rounded-2xl w-full max-w-2xl max-h-[92dvh] flex flex-col shadow-xl overflow-hidden">
            <div className="flex justify-between items-center p-4 sm:p-6 border-b border-stone-100 shrink-0">
              <h2 className="text-lg sm:text-xl font-bold text-stone-800">{parsing ? t.parsingReceipt : (editingId ? t.edit : t.addTransaction)}</h2>
              <button onClick={() => setIsModalOpen(false)} className="text-stone-400 hover:text-stone-600 p-1">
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
                    <button type="button" onClick={() => setOcrNotice(null)} className="text-amber-500 hover:text-amber-700 ml-2 font-bold text-sm">✕</button>
                  </div>
                )}
                <form onSubmit={handleSave} className="p-4 sm:p-6 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-stone-700 mb-1">{t.type}</label>
                    <select 
                      value={formData.type}
                      onChange={e => setFormData({
                        ...formData, 
                        type: e.target.value as 'INCOME'|'EXPENSE',
                        category: '',
                        subCategory: ''
                      })}
                      className="w-full px-4 py-2 bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    >
                      <option value="EXPENSE">{t.expense}</option>
                      <option value="INCOME">{t.income}</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-stone-700 mb-1">{t.dateBS}</label>
                    <NepaliDatePicker value={formData.dateBS} onChange={(val) => setFormData({...formData, dateBS: val})} />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-stone-700 mb-1">{t.amount}</label>
                    <input
                      type="number"
                      value={formData.amount}
                      onChange={e => setFormData({...formData, amount: e.target.value})}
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
                         const isInv = ['feed', 'medicine', 'seed', 'fertilizer', 'दाना', 'औषधि', 'बिउ', 'मल', 'विषादी'].some(k => val.toLowerCase().includes(k));
                         setFormData(prev => ({
                           ...prev, 
                           category: val,
                           ...((isInv && prev.type === 'EXPENSE' && !editingId) ? { addToInventory: true, inventoryItemName: val } : {})
                         }));
                      }}
                      onSubCategoryChange={(val) => {
                         const isInv = ['feed', 'medicine', 'seed', 'fertilizer', 'दाना', 'औषधि', 'बिउ', 'मल', 'विषादी'].some(k => val.toLowerCase().includes(k));
                         setFormData(prev => ({
                           ...prev, 
                           subCategory: val,
                           ...((isInv && prev.type === 'EXPENSE' && !editingId) ? { addToInventory: true, inventoryItemName: val } : {})
                         }));
                      }}
                      required
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-stone-700 mb-1">{t.partyOrPartner || 'Party / Partner'} (Optional)</label>
                    <select 
                      value={formData.partyId}
                      onChange={e => {
                        const pid = e.target.value;
                        const p = parties.find(item => item.id === pid);
                        setFormData(prev => ({
                          ...prev,
                          partyId: pid,
                          ...(!editingId && !prev.category && p?.balanceCategory
                            ? {
                                type: p.type === 'BUYER' ? 'INCOME' : 'EXPENSE',
                                category: p.balanceCategory,
                                subCategory: p.balanceSubCategory || '',
                              }
                            : {}),
                          notes: !editingId && !prev.notes.trim() && p?.balanceReason ? p.balanceReason : prev.notes,
                        }));
                        if (!editingId) {
                          setApplyPartyBalance(Boolean(p && (Number(p.pendingBalance) || 0) > 0));
                        }
                      }}
                      className="w-full px-4 py-2 bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    >
                      <option value="">{language === 'ne' ? '-- छान्नुहोस् --' : '-- Select Party or Partner --'}</option>
                      {partners.length > 0 && (
                        <optgroup label={language === 'ne' ? 'साझेदारहरू (Partners)' : 'Partners'}>
                          {partners.map(p => (
                            <option key={p.id} value={p.id}>{p.name} ({language === 'ne' ? 'साझेदार' : 'Partner'})</option>
                          ))}
                        </optgroup>
                      )}
                      {parties.length > 0 && (
                        <optgroup label={language === 'ne' ? 'पार्टीहरू (Parties)' : 'Parties (Buyers & Suppliers)'}>
                          {parties.map(p => (
                            <option key={p.id} value={p.id}>{p.name} ({p.type === 'BUYER' ? (language === 'ne' ? 'क्रेता' : 'Buyer') : (language === 'ne' ? 'आपूर्तिकर्ता' : 'Supplier')})</option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-stone-700 mb-1">{t.paymentMethod}</label>
                    <select 
                      value={formData.paymentMethod}
                      onChange={e => {
                        const pm = e.target.value;
                        setFormData({...formData, paymentMethod: pm});
                        if (editingId && editingOldWasCredit && pm !== 'CREDIT') {
                          setApplyPartyBalance(false);
                        } else if (!editingId && pm !== 'CREDIT') {
                          const p = parties.find(item => item.id === formData.partyId);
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

                {(() => {
                  const selectedParty = parties.find(p => p.id === formData.partyId);
                  if (!selectedParty || formData.paymentMethod === 'CREDIT') return null;
                  const pBal = Number(selectedParty.pendingBalance) || 0;
                  return (
                    <div className="p-3 bg-emerald-50/70 border border-emerald-200 rounded-xl text-xs space-y-1.5">
                      <div className="flex items-center justify-between text-emerald-950 font-semibold">
                        <span>
                          {selectedParty.name} ({selectedParty.type === 'SUPPLIER' ? (language === 'ne' ? 'आपूर्तिकर्ता' : 'Supplier') : (language === 'ne' ? 'क्रेता' : 'Buyer')})
                        </span>
                        <span className={pBal > 0 ? 'text-rose-700 font-bold' : 'text-emerald-700'}>
                          {pBal > 0
                            ? `${selectedParty.type === 'SUPPLIER' ? (language === 'ne' ? 'दिन बाँकी' : 'To Pay') : (language === 'ne' ? 'लिन बाँकी' : 'To Get')}: Rs. ${pBal.toLocaleString()}`
                            : (language === 'ne' ? 'हाल बाँकी: Rs. 0' : 'Current Due: Rs. 0')}
                        </span>
                      </div>
                      {(selectedParty.balanceCategory || selectedParty.balanceSubCategory || selectedParty.balanceReason) && (
                        <div className="text-[11px] text-amber-900 bg-amber-50/80 border border-amber-200/80 rounded-lg px-2.5 py-1 space-y-0.5">
                          {(selectedParty.balanceCategory || selectedParty.balanceSubCategory) && (
                            <div>
                              <span className="font-semibold">{language === 'ne' ? 'वर्ग: ' : 'Category: '}</span>
                              <span>
                                {selectedParty.balanceSubCategory
                                  ? `${selectedParty.balanceCategory} › ${selectedParty.balanceSubCategory}`
                                  : selectedParty.balanceCategory}
                              </span>
                            </div>
                          )}
                          {selectedParty.balanceReason && (
                            <div>
                              <span className="font-semibold">{language === 'ne' ? 'विवरण: ' : 'Remarks: '}</span>
                              <span>{selectedParty.balanceReason}</span>
                            </div>
                          )}
                        </div>
                      )}
                      <label className="flex items-center space-x-2 cursor-pointer text-stone-700">
                        <input
                          type="checkbox"
                          checked={applyPartyBalance}
                          onChange={(e) => setApplyPartyBalance(e.target.checked)}
                          className="w-4 h-4 text-emerald-600 rounded focus:ring-emerald-500"
                        />
                        <span>
                          {pBal > 0
                            ? (language === 'ne'
                                ? 'यो रकमबाट पार्टीको बाँकी खाता हिसाब (तिर्न/लिन बाँकी) घटाउनुहोस्'
                                : 'Deduct this payment from party pending Khata balance')
                            : (language === 'ne'
                                ? 'पार्टीको खातामा अग्रिम भुक्तानी / एडभान्स रूपमा घटाउनुहोस्'
                                : 'Record as Advance in party Khata balance')}
                        </span>
                      </label>
                    </div>
                  );
                })()}

                <div>
                  <label className="block text-sm font-medium text-stone-700 mb-1">{t.notes}</label>
                  <textarea 
                    value={formData.notes}
                    onChange={e => setFormData({...formData, notes: e.target.value})}
                    rows={2}
                    className="w-full px-4 py-2 border border-stone-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                {batches.length > 0 && (
                  <div>
                    <label className="block text-sm font-medium text-stone-700 mb-1">
                      {t.linkedBatch || (language === 'ne' ? 'सम्बन्धित पशुपन्छी / ब्याच (ऐच्छिक)' : 'Linked Livestock / Batch (Optional)')}
                    </label>
                    <select
                      value={formData.batchId}
                      onChange={e => setFormData({ ...formData, batchId: e.target.value })}
                      className="w-full px-4 py-2 bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 text-sm"
                    >
                      <option value="">{language === 'ne' ? '-- ब्याच छान्नुहोस् (ऐच्छिक) --' : '-- Select Batch (Optional) --'}</option>
                      {batches
                        .filter(b => b.status !== 'COMPLETED' || b.id === formData.batchId)
                        .map(b => (
                          <option key={b.id} value={b.id}>
                            {b.batchName}
                          </option>
                        ))}
                    </select>
                  </div>
                )}

                {/* Bill / Receipt Attachment Section (Automatically saved to Gallery & Receipts) */}
                <div className="bg-stone-50 p-4 rounded-xl border border-stone-200 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <span className="text-sm font-semibold text-stone-800 flex items-center gap-1.5">
                        <Paperclip size={15} className="text-emerald-600" />
                        <span>{t.attachBillReceipt || (language === 'ne' ? 'बिल / रसिद संलग्न गर्नुहोस् (ऐच्छिक)' : 'Attach Bill / Receipt (Optional)')}</span>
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
                        onChange={handleBillFileChange}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => billInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-stone-300 hover:bg-stone-100 text-stone-700 rounded-lg text-xs font-semibold transition-colors"
                      >
                        <UploadCloud size={14} />
                        <span>{t.chooseFromDevice || (language === 'ne' ? 'फाइल छान्नुहोस्' : 'Choose File')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleCameraBillCapture}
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
                        {pendingReceiptPreview === 'PDF_PREVIEW' || (!pendingReceiptPreview && existingReceiptType === 'pdf') ? (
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
                            {pendingReceiptFile?.name || existingReceiptName || (language === 'ne' ? 'संलग्न बिल' : 'Attached Bill')}
                          </p>
                          <p className="text-[11px] text-emerald-600 font-medium">
                            {pendingReceiptFile
                              ? (language === 'ne' ? 'सेभ गर्दा ग्यालरीमा अपलोड हुनेछ' : 'Ready to save to Gallery & Receipts')
                              : (language === 'ne' ? 'पहिले नै संलग्न बिल' : 'Already attached')}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {(existingReceiptUrl || (pendingReceiptPreview && pendingReceiptPreview !== 'PDF_PREVIEW')) && (
                          <button
                            type="button"
                            onClick={() =>
                              setBillPreviewModal({
                                url: (pendingReceiptPreview && pendingReceiptPreview !== 'PDF_PREVIEW' ? pendingReceiptPreview : existingReceiptUrl) || '',
                                name: pendingReceiptFile?.name || existingReceiptName || 'Bill',
                                type: pendingReceiptPreview === 'PDF_PREVIEW' ? 'pdf' : (existingReceiptType || 'image'),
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
                          onClick={() => {
                            setPendingReceiptFile(null);
                            setPendingReceiptPreview(null);
                            setReceiptRemoved(true);
                          }}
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
                        onChange={(e) => setFormData({...formData, addToInventory: e.target.checked})}
                        className="w-4 h-4 text-emerald-600 rounded focus:ring-emerald-500"
                      />
                      <span className="font-medium text-stone-800">{t.addToInventory || 'Add to Inventory Stock'}</span>
                    </label>

                    {formData.addToInventory && (
                      <div className="grid grid-cols-2 gap-4 animate-in fade-in zoom-in-95 duration-200">
                        <div>
                          <label className="block text-sm font-medium text-stone-700 mb-1">{t.itemName}</label>
                          <input 
                            type="text" 
                            required
                            value={formData.inventoryItemName}
                            onChange={(e) => setFormData({...formData, inventoryItemName: e.target.value})}
                            className="w-full px-4 py-2 border border-stone-200 rounded-xl focus:ring-2 focus:ring-emerald-500"
                            placeholder="e.g. Fish Feed"
                          />
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-stone-700 mb-1">Quantity (परिमाण)</label>
                          <input 
                            type="number" 
                            required
                            min="0"
                            step="0.01"
                            value={formData.quantity}
                            onChange={(e) => setFormData({...formData, quantity: e.target.value})}
                            className="w-full px-4 py-2 border border-stone-200 rounded-xl focus:ring-2 focus:ring-emerald-500"
                          />
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-stone-700 mb-1">{t.unit}</label>
                          <select 
                            value={formData.unit}
                            onChange={(e) => setFormData({...formData, unit: e.target.value})}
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
                          <label className="block text-sm font-medium text-stone-700 mb-1">{t.unitPrice}</label>
                          <input 
                            type="number"
                            min="0"
                            step="0.01"
                            value={formData.unitPrice}
                            onChange={(e) => setFormData({...formData, unitPrice: e.target.value})}
                            className="w-full px-4 py-2 border border-stone-200 rounded-xl focus:ring-2 focus:ring-emerald-500"
                            placeholder="Auto-calculated if blank"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div className="pt-4 flex justify-end space-x-3">
                  <button type="button" onClick={() => setIsModalOpen(false)} className="px-5 py-2.5 text-stone-600 font-medium hover:bg-stone-100 rounded-xl transition-colors">
                    {t.cancel}
                  </button>
                  <button type="submit" disabled={isSavingTx} className="flex items-center space-x-2 px-5 py-2.5 bg-emerald-600 text-white font-medium hover:bg-emerald-700 disabled:opacity-60 rounded-xl transition-colors">
                    <Save size={18} />
                    <span>{isSavingTx ? (t.saving || 'Saving...') : t.saveEntry}</span>
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      </div>
      )}

      {/* Preview Modal */}
      {previewTx && (
        <div className="fixed inset-0 bg-stone-900/50 flex items-center justify-center p-3 sm:p-4 z-50">
          <div className="bg-white rounded-2xl w-full max-w-md max-h-[92dvh] flex flex-col shadow-xl overflow-hidden">
            <div className={`p-6 text-white ${previewTx.type === 'INCOME' ? 'bg-emerald-600' : 'bg-rose-600'} flex justify-between items-start`}>
              <div>
                <span className="text-white/80 text-sm font-medium uppercase tracking-wider">{previewTx.type === 'INCOME' ? t.income : t.expense}</span>
                <h2 className="text-3xl font-bold mt-1">{formatCurrency(previewTx.amount)}</h2>
              </div>
              <button onClick={() => setPreviewTx(null)} className="text-white/80 hover:text-white p-1">
                <X size={24} />
              </button>
            </div>
            
            <div className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-y-4 gap-x-6 text-sm">
                <div>
                  <p className="text-stone-500 mb-1">{t.dateBS}</p>
                  <p className="font-medium text-stone-900">{formatDate(previewTx.dateBS)}</p>
                </div>
                <div>
                  <p className="text-stone-500 mb-1">{t.category}</p>
                  <p className="font-medium text-stone-900">
                    {getDisplayCategory(previewTx)}
                  </p>
                </div>
                <div>
                  <p className="text-stone-500 mb-1">{t.paymentMethod}</p>
                  <p className="font-medium text-stone-900">{previewTx.paymentMethod || 'CASH'}</p>
                </div>
                <div>
                  <p className="text-stone-500 mb-1">{t.partyOrPartner || 'Party / Partner'}</p>
                  {(() => {
                    const info = getPartyOrPartnerInfo(previewTx);
                    if (!info) return <p className="font-medium text-stone-900">-</p>;
                    return (
                      <div className="flex items-center space-x-2">
                        <p className="font-semibold text-stone-900">{info.name}</p>
                        <span className={`text-[11px] px-2 py-0.5 rounded-md border font-medium ${info.badgeColor}`}>
                          {info.badgeLabel}
                        </span>
                      </div>
                    );
                  })()}
                </div>
              </div>

              {getDisplayNotes(previewTx) && (
                <div className="pt-4 border-t border-stone-100">
                  <p className="text-stone-500 text-sm mb-2">{t.notes || 'Notes'}</p>
                  <div className="bg-stone-50 p-4 rounded-xl text-stone-700 text-sm whitespace-pre-wrap">
                    {getDisplayNotes(previewTx)}
                  </div>
                </div>
              )}

              {previewTx.receiptUrl && (
                <div className="pt-4 border-t border-stone-100">
                  <p className="text-stone-500 text-sm mb-2">{t.billAttached || 'Attached Bill / Receipt'}</p>
                  <div
                    onClick={() => setBillPreviewModal({ url: previewTx.receiptUrl!, name: previewTx.receiptName, type: previewTx.receiptType })}
                    className="rounded-xl border border-stone-200 overflow-hidden bg-stone-50 cursor-pointer hover:border-emerald-400 transition-colors"
                  >
                    {previewTx.receiptType === 'pdf' ? (
                      <div className="p-4 flex items-center justify-between text-sm text-rose-700 font-medium">
                        <span className="flex items-center gap-2"><FileText size={18} /> {previewTx.receiptName || 'PDF Bill'}</span>
                        <span className="text-xs underline">{t.viewBill || 'View'}</span>
                      </div>
                    ) : (
                      <img src={previewTx.receiptUrl} alt={previewTx.receiptName || 'Receipt'} className="w-full max-h-48 object-contain bg-stone-100" />
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="p-4 border-t border-stone-100 bg-stone-50 flex justify-end gap-3 shrink-0">
              <button onClick={() => { openEdit(previewTx); setPreviewTx(null); }} className="px-4 py-2 text-blue-700 font-medium hover:bg-blue-100 rounded-xl transition-colors">
                {t.edit || 'Edit'}
              </button>
              <button onClick={() => setPreviewTx(null)} className="px-4 py-2 bg-stone-200 text-stone-800 font-medium hover:bg-stone-300 rounded-xl transition-colors">
                {t.cancel || 'Close'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bill Quick Lightbox Modal */}
      {billPreviewModal && (
        <div
          className="fixed inset-0 bg-stone-950/85 backdrop-blur-xs flex flex-col items-center justify-center p-4 z-[80]"
          onClick={() => setBillPreviewModal(null)}
        >
          <div
            className="bg-white rounded-2xl w-full max-w-3xl max-h-[90dvh] flex flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-stone-200 bg-stone-50">
              <h3 className="font-bold text-stone-800 text-sm truncate">
                {billPreviewModal.name || t.billAttached || 'Bill / Receipt'}
              </h3>
              <button
                onClick={() => setBillPreviewModal(null)}
                className="p-1.5 rounded-lg text-stone-500 hover:bg-stone-200"
              >
                <X size={18} />
              </button>
            </div>
            <div className="flex-1 overflow-auto p-4 bg-stone-100 flex items-center justify-center">
              {billPreviewModal.type === 'pdf' ? (
                <iframe src={billPreviewModal.url} title="Bill PDF" className="w-full h-[70dvh] rounded-lg bg-white" />
              ) : (
                <img src={billPreviewModal.url} alt="Bill Preview" className="max-w-full max-h-[75dvh] object-contain rounded-lg shadow-sm" />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
