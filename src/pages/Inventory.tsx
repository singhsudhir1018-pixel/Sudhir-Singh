import React, { useState, useEffect, useMemo } from 'react';
import { useAppStore } from '../store';
import CategorySelect from '../components/CategorySelect';
import { translations } from '../lib/translations';
import {
  Plus,
  Minus,
  Save,
  X,
  Edit2,
  Trash2,
  History,
  AlertTriangle,
  Package,
  Search,
  RotateCcw,
  PackageX,
  ClipboardList,
  CheckCircle2,
  AlertCircle,
  Layers,
} from 'lucide-react';
import {
  collection,
  onSnapshot,
  query,
  where,
  updateDoc,
  doc,
  runTransaction,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { InventoryItem, InventoryLog, InventoryLogReason, InventoryLot, Category } from '../types';
import NepaliDatePicker from '../components/NepaliDatePicker';
import NepaliDate from 'nepali-datetime';
import { useFormatters } from '../hooks/useFormatters';
import {
  normalizeItemLots,
  summarizeLots,
  addLotToInventory,
  deductFromInventoryLots,
} from '../lib/inventoryLotHelper';

type ActiveTab = 'SUMMARY' | 'LOTS' | 'LOGS';
type AdjustMode = 'ADD' | 'DEDUCT';

export default function Inventory() {
  const { language, farmId } = useAppStore();
  const t = translations[language];
  const { formatDate, formatNumber, formatCurrency } = useFormatters();

  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [logs, setLogs] = useState<InventoryLog[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);

  // Tabs & filters
  const [activeTab, setActiveTab] = useState<ActiveTab>('SUMMARY');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'LOW_STOCK' | 'HAS_LOSS'>('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [logTypeFilter, setLogTypeFilter] = useState<'ALL' | 'LOSS' | 'USED' | 'ADD'>('ALL');

  // Add/Edit Item Modal
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const initialForm = {
    itemName: '',
    category: '',
    subCategory: '',
    currentStock: '',
    unit: 'kg',
    minThreshold: '10',
    unitPrice: '',
    expiryDateBS: '',
  };
  const [formData, setFormData] = useState(initialForm);
  const [itemError, setItemError] = useState<string | null>(null);
  const [isSavingItem, setIsSavingItem] = useState(false);

  // Quick Stock Adjustment Modal (ADD or DEDUCT with reason & lot pricing)
  const [isAdjustModalOpen, setIsAdjustModalOpen] = useState(false);
  const [adjustTarget, setAdjustTarget] = useState<InventoryItem | null>(null);
  const [adjustMode, setAdjustMode] = useState<AdjustMode>('DEDUCT');
  const [adjustForm, setAdjustForm] = useState({
    reasonCategory: 'DAMAGED' as InventoryLogReason,
    quantity: '',
    dateBS: new NepaliDate().format('YYYY MMMM DD'),
    reason: '',
    unitPrice: '',
    totalAmount: '',
    selectedLotId: 'FIFO',
    expiryDateBS: '',
  });
  const [adjustError, setAdjustError] = useState<string | null>(null);
  const [isSavingAdjust, setIsSavingAdjust] = useState(false);

  // Item History & Price Lots Modal
  const [historyItem, setHistoryItem] = useState<InventoryItem | null>(null);
  const [revertingLogId, setRevertingLogId] = useState<string | null>(null);
  const [confirmRevertLog, setConfirmRevertLog] = useState<InventoryLog | null>(null);
  const [revertError, setRevertError] = useState<string | null>(null);

  // Delete Item Confirmation Modal
  const [deleteTargetItem, setDeleteTargetItem] = useState<InventoryItem | null>(null);
  const [isDeletingItem, setIsDeletingItem] = useState(false);

  // Inline feedback banner
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(null), 4000);
    return () => clearTimeout(timer);
  }, [feedback]);

  useEffect(() => {
    if (!farmId) return;
    setLoading(true);

    const unsubInv = onSnapshot(
      query(collection(db, 'inventory'), where('farmId', '==', farmId)),
      (snap) => {
        const data: InventoryItem[] = [];
        snap.forEach((d) => data.push({ id: d.id, ...d.data() } as InventoryItem));
        data.sort((a, b) => (a.itemName || '').localeCompare(b.itemName || ''));
        setInventory(data);
        setLoading(false);
      },
      () => setLoading(false)
    );

    const unsubLogs = onSnapshot(
      query(collection(db, 'inventoryLogs'), where('farmId', '==', farmId)),
      (snap) => {
        const data: InventoryLog[] = [];
        snap.forEach((d) => data.push({ id: d.id, ...d.data() } as InventoryLog));
        data.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        setLogs(data);
      }
    );

    const unsubCats = onSnapshot(
      query(collection(db, 'categories'), where('farmId', '==', farmId)),
      (snap) => {
        const data: Category[] = [];
        snap.forEach((d) => data.push({ id: d.id, ...d.data() } as Category));
        setCategories(data);
      }
    );

    return () => {
      unsubInv();
      unsubLogs();
      unsubCats();
    };
  }, [farmId]);

  // Stock & lot calculations per item
  const getItemTotals = (item: InventoryItem) => {
    const current = Math.max(0, Number(item.currentStock) || 0);
    const damagedLost = Math.max(0, Number(item.damagedLostStock) || 0);
    const used = Math.max(0, Number(item.usedStock) || 0);
    const totalHad = current + damagedLost + used;

    const lots = normalizeItemLots(item);
    const lotSummary = summarizeLots(lots, current, Number(item.unitPrice) || 0);

    const itemLossLogs = logs.filter(
      (l) =>
        l.itemId === item.id &&
        l.actionType === 'DEDUCT' &&
        l.reasonCategory !== 'USED'
    );
    const loggedLossValue = itemLossLogs.reduce((s, l) => s + (Number(l.lossValue) || 0), 0);
    const fallbackUnitPrice = lotSummary.weightedAvgPrice || Number(item.unitPrice) || 0;
    const lossValue =
      loggedLossValue > 0
        ? Math.round(loggedLossValue * 100) / 100
        : Math.round(damagedLost * fallbackUnitPrice * 100) / 100;

    return {
      current,
      damagedLost,
      used,
      totalHad,
      unitPrice: fallbackUnitPrice,
      stockValue:
        typeof item.totalStockValue === 'number' && Array.isArray(item.lots) && item.lots.length > 0
          ? item.totalStockValue
          : lotSummary.totalValue,
      lossValue,
      activeLots: lotSummary.activeLots,
      hasMultipleRates: lotSummary.hasMultipleRates,
      minRate: lotSummary.minRate,
      maxRate: lotSummary.maxRate,
    };
  };

  // All active price lots flattened across all inventory items (for the Price Lots tab)
  const allActivePriceLots = useMemo(() => {
    const rows: Array<{
      item: InventoryItem;
      lot: InventoryLot;
      currentValue: number;
    }> = [];

    inventory.forEach((item) => {
      const lots = normalizeItemLots(item).filter((l) => l.remainingQty > 0);
      lots.forEach((lot) => {
        rows.push({
          item,
          lot,
          currentValue: Math.round(lot.remainingQty * lot.unitPrice * 100) / 100,
        });
      });
    });

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return rows.filter(
        (r) =>
          (r.item.itemName || '').toLowerCase().includes(q) ||
          (r.item.category || '').toLowerCase().includes(q) ||
          (r.lot.notes || '').toLowerCase().includes(q)
      );
    }
    return rows;
  }, [inventory, searchQuery]);

  // Global summary KPIs
  const summaryStats = useMemo(() => {
    let totalItems = inventory.length;
    let totalStockValue = 0;
    let lowStockCount = 0;
    let outOfStockCount = 0;
    let totalLossValue = 0;
    let itemsWithDamageCount = 0;
    let damageEventCount = 0;
    let usedEventCount = 0;

    inventory.forEach((item) => {
      const { current, damagedLost, stockValue, lossValue } = getItemTotals(item);
      totalStockValue += stockValue;
      totalLossValue += lossValue;
      if (current <= 0) outOfStockCount++;
      if (current < (Number(item.minThreshold) || 0)) lowStockCount++;
      if (damagedLost > 0) itemsWithDamageCount++;
    });

    logs.forEach((l) => {
      if (
        l.reasonCategory === 'DAMAGED' ||
        l.reasonCategory === 'LOST' ||
        l.reasonCategory === 'EXPIRED' ||
        l.reasonCategory === 'OTHER_DEDUCT'
      ) {
        damageEventCount++;
      } else if (l.reasonCategory === 'USED') {
        usedEventCount++;
      }
    });

    return {
      totalItems,
      totalStockValue,
      lowStockCount,
      outOfStockCount,
      totalLossValue,
      itemsWithDamageCount,
      damageEventCount,
      usedEventCount,
    };
  }, [inventory, logs]);

  const inventoryCategories = useMemo(() => {
    const set = new Set<string>();
    inventory.forEach((i) => {
      if (i.category) set.add(i.category);
    });
    categories.filter((c) => c.type === 'INVENTORY').forEach((c) => set.add(c.name));
    return Array.from(set).sort();
  }, [inventory, categories]);

  const filteredInventory = useMemo(() => {
    return inventory.filter((item) => {
      if (categoryFilter !== 'ALL' && item.category !== categoryFilter) return false;
      const { current, damagedLost } = getItemTotals(item);
      if (statusFilter === 'LOW_STOCK' && current >= (Number(item.minThreshold) || 0)) return false;
      if (statusFilter === 'HAS_LOSS' && damagedLost <= 0) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchName = (item.itemName || '').toLowerCase().includes(q);
        const matchCat = (item.category || '').toLowerCase().includes(q);
        const matchSub = (item.subCategory || '').toLowerCase().includes(q);
        if (!matchName && !matchCat && !matchSub) return false;
      }
      return true;
    });
  }, [inventory, categoryFilter, statusFilter, searchQuery, logs]);

  const filteredLogs = useMemo(() => {
    return logs.filter((l) => {
      if (logTypeFilter === 'LOSS') {
        if (!['DAMAGED', 'LOST', 'EXPIRED', 'OTHER_DEDUCT'].includes(l.reasonCategory)) return false;
      } else if (logTypeFilter === 'USED') {
        if (l.reasonCategory !== 'USED') return false;
      } else if (logTypeFilter === 'ADD') {
        if (l.actionType !== 'ADD') return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchItem = (l.itemName || '').toLowerCase().includes(q);
        const matchReason = (l.reason || '').toLowerCase().includes(q);
        if (!matchItem && !matchReason) return false;
      }
      return true;
    });
  }, [logs, logTypeFilter, searchQuery]);

  const getReasonBadge = (reasonCat: InventoryLogReason) => {
    switch (reasonCat) {
      case 'DAMAGED':
        return {
          label: t.reasonDamaged || 'Damaged / Spoiled',
          cls: 'bg-rose-100 text-rose-700 border-rose-200',
        };
      case 'LOST':
        return {
          label: t.reasonLost || 'Lost / Missing',
          cls: 'bg-red-100 text-red-700 border-red-200',
        };
      case 'EXPIRED':
        return {
          label: t.reasonExpired || 'Expired',
          cls: 'bg-amber-100 text-amber-800 border-amber-200',
        };
      case 'USED':
        return {
          label: t.reasonUsed || 'Used / Consumed',
          cls: 'bg-sky-100 text-sky-700 border-sky-200',
        };
      case 'OTHER_DEDUCT':
        return {
          label: t.reasonOther || 'Other Deduction',
          cls: 'bg-stone-100 text-stone-700 border-stone-300',
        };
      case 'INITIAL':
        return {
          label: t.reasonInitial || 'Opening Stock',
          cls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        };
      case 'ADD':
      default:
        return {
          label: t.reasonPurchased || 'Added Stock',
          cls: 'bg-emerald-100 text-emerald-700 border-emerald-200',
        };
    }
  };

  const quickReasonChips = useMemo(() => {
    if (adjustMode === 'ADD') {
      return language === 'ne'
        ? ['नयाँ खरिद गरिएको', 'फिर्ता आएको सामान', 'स्टक मिलान (थप)']
        : ['New purchase', 'Returned stock', 'Stock count correction'];
    }
    switch (adjustForm.reasonCategory) {
      case 'DAMAGED':
        return language === 'ne'
          ? ['चिसो / पानीले बिग्रियो', 'मुसा / किराले खायो', 'फुट्यो / पोखियो', 'ढुसी / सड्यो']
          : ['Moisture / Water damage', 'Pest / Rodent damage', 'Broken / Spilled', 'Mold / Spoiled'];
      case 'LOST':
        return language === 'ne'
          ? ['हरायो / भेटिएन', 'चोरी भयो', 'तौल / गन्ती घट्यो']
          : ['Lost / Missing', 'Stolen', 'Shrinkage / Weight loss'];
      case 'EXPIRED':
        return language === 'ne'
          ? ['प्रयोग म्याद सकियो', 'पुरानो स्टक नष्ट गरियो']
          : ['Shelf life expired', 'Old stock disposed'];
      case 'USED':
        return language === 'ne'
          ? ['दैनिक दाना / फार्ममा प्रयोग', 'औषधि / उपचारमा प्रयोग', 'ब्याचमा खपत']
          : ['Daily farm feeding', 'Treatment / Medication', 'Used in batch'];
      default:
        return language === 'ne'
          ? ['स्टक मिलान (घटाइयो)', 'नमूना / परीक्षणमा दिइयो']
          : ['Stock audit adjustment', 'Sample / Testing'];
    }
  }, [adjustMode, adjustForm.reasonCategory, language]);

  // Add / Edit Item handlers
  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!farmId || isSavingItem) return;

    const stockQty = Number(formData.currentStock);
    const minThresh = Number(formData.minThreshold);
    const unitPriceNum = formData.unitPrice ? Number(formData.unitPrice) : 0;

    if (!formData.itemName.trim()) {
      setItemError(language === 'ne' ? 'कृपया सामानको नाम लेख्नुहोस्।' : 'Please enter an item name.');
      return;
    }
    if (isNaN(stockQty) || stockQty < 0) {
      setItemError(language === 'ne' ? 'कृपया सही स्टक मात्रा लेख्नुहोस्।' : 'Please enter a valid stock quantity.');
      return;
    }

    setIsSavingItem(true);
    setItemError(null);

    try {
      if (editingId) {
        const existingItem = inventory.find((i) => i.id === editingId);
        const existingLots = existingItem ? normalizeItemLots(existingItem) : [];
        const hasMultiple = summarizeLots(existingLots).hasMultipleRates;

        const updatePayload: Record<string, any> = {
          itemName: formData.itemName.trim(),
          category: formData.category,
          subCategory: formData.subCategory,
          unit: formData.unit,
          minThreshold: isNaN(minThresh) ? 0 : minThresh,
          expiryDateBS: formData.expiryDateBS,
        };

        if (!hasMultiple) {
          const todayBS = new NepaliDate().format('YYYY MMMM DD');
          const { updatedLots, totalValue } = addLotToInventory(
            [],
            stockQty,
            unitPriceNum,
            existingLots[0]?.dateBS || todayBS,
            existingLots[0]?.notes || 'Updated Stock'
          );
          updatePayload.currentStock = stockQty;
          updatePayload.unitPrice = unitPriceNum;
          updatePayload.totalStockValue = totalValue;
          updatePayload.lots = stockQty > 0 ? updatedLots : [];
        }

        await updateDoc(doc(db, 'inventory', editingId), updatePayload);
        setFeedback({
          type: 'success',
          message: language === 'ne' ? 'सामग्री विवरण अद्यावधिक भयो।' : 'Inventory item updated.',
        });
      } else {
        const todayBS = new NepaliDate().format('YYYY MMMM DD');
        await runTransaction(db, async (transaction) => {
          const itemRef = doc(collection(db, 'inventory'));
          const { updatedLots, newLotId, totalValue } =
            stockQty > 0
              ? addLotToInventory(
                  [],
                  stockQty,
                  unitPriceNum,
                  todayBS,
                  language === 'ne' ? 'प्रारम्भिक स्टक' : 'Opening Stock'
                )
              : { updatedLots: [], newLotId: '', totalValue: 0 };

          transaction.set(itemRef, {
            farmId,
            itemName: formData.itemName.trim(),
            category: formData.category,
            subCategory: formData.subCategory,
            currentStock: stockQty,
            addedStock: 0,
            usedStock: 0,
            damagedLostStock: 0,
            unit: formData.unit,
            minThreshold: isNaN(minThresh) ? 0 : minThresh,
            unitPrice: unitPriceNum,
            totalStockValue: totalValue,
            lots: updatedLots,
            expiryDateBS: formData.expiryDateBS,
            createdAt: Date.now(),
          });

          if (stockQty > 0) {
            const logRef = doc(collection(db, 'inventoryLogs'));
            transaction.set(logRef, {
              farmId,
              itemId: itemRef.id,
              itemName: formData.itemName.trim(),
              unit: formData.unit,
              actionType: 'ADD',
              reasonCategory: 'INITIAL',
              quantity: stockQty,
              previousStock: 0,
              newStock: stockQty,
              dateBS: todayBS,
              reason: language === 'ne' ? 'प्रारम्भिक स्टक दर्ता' : 'Opening stock added',
              unitPrice: unitPriceNum,
              totalValue,
              lotId: newLotId,
              createdAt: Date.now(),
            });
          }
        });
        setFeedback({
          type: 'success',
          message: language === 'ne' ? 'नयाँ सामग्री स्टकमा थपियो।' : 'New item added to inventory.',
        });
      }
      setIsModalOpen(false);
      setEditingId(null);
      setFormData(initialForm);
    } catch (err) {
      console.error('Save failed', err);
      setItemError(language === 'ne' ? 'बचत गर्न समस्या भयो।' : 'Failed to save item.');
    } finally {
      setIsSavingItem(false);
    }
  };

  const openEdit = (item: InventoryItem) => {
    setEditingId(item.id);
    setItemError(null);
    setFormData({
      itemName: item.itemName,
      category: item.category,
      subCategory: item.subCategory || '',
      currentStock: item.currentStock.toString(),
      unit: item.unit,
      minThreshold: item.minThreshold.toString(),
      unitPrice: item.unitPrice ? item.unitPrice.toString() : '',
      expiryDateBS: item.expiryDateBS || '',
    });
    setIsModalOpen(true);
  };

  // Open Quick Adjustment Modal (supports opening with pre-selected item OR from top bar)
  const openAdjustModal = (
    item: InventoryItem | null,
    mode: AdjustMode,
    presetReasonCategory?: InventoryLogReason,
    presetLotId = 'FIFO'
  ) => {
    const resolvedItem =
      item ||
      (mode === 'DEDUCT'
        ? inventory.find((i) => i.currentStock > 0) || inventory[0] || null
        : inventory[0] || null);

    setAdjustTarget(resolvedItem);
    setAdjustMode(mode);
    setAdjustForm({
      reasonCategory:
        presetReasonCategory || (mode === 'ADD' ? 'ADD' : 'DAMAGED'),
      quantity: '',
      dateBS: new NepaliDate().format('YYYY MMMM DD'),
      reason: '',
      unitPrice: resolvedItem?.unitPrice ? resolvedItem.unitPrice.toString() : '',
      totalAmount: '',
      selectedLotId: presetLotId,
      expiryDateBS: resolvedItem?.expiryDateBS || '',
    });
    setAdjustError(null);
    setIsAdjustModalOpen(true);
  };

  // Handle changing target item inside modal
  const handleSelectAdjustItem = (itemId: string) => {
    const found = inventory.find((i) => i.id === itemId) || null;
    setAdjustTarget(found);
    setAdjustForm((prev) => ({
      ...prev,
      quantity: '',
      unitPrice: found?.unitPrice ? found.unitPrice.toString() : '',
      totalAmount: '',
      selectedLotId: 'FIFO',
      expiryDateBS: found?.expiryDateBS || '',
    }));
    setAdjustError(null);
  };

  // Auto-sync quantity, unitPrice, totalAmount inside Add Stock mode
  const handleAddPricingChange = (
    field: 'quantity' | 'unitPrice' | 'totalAmount',
    val: string
  ) => {
    setAdjustForm((prev) => {
      const next = { ...prev, [field]: val };
      if (adjustMode !== 'ADD') return next;

      const qty = Number(field === 'quantity' ? val : prev.quantity);
      const rate = Number(field === 'unitPrice' ? val : prev.unitPrice);
      const total = Number(field === 'totalAmount' ? val : prev.totalAmount);

      if (field === 'quantity') {
        if (qty > 0 && rate > 0) {
          next.totalAmount = (Math.round(qty * rate * 100) / 100).toString();
        } else if (qty > 0 && total > 0 && !prev.unitPrice) {
          next.unitPrice = (Math.round((total / qty) * 100) / 100).toString();
        }
      } else if (field === 'unitPrice') {
        if (qty > 0 && rate >= 0) {
          next.totalAmount = (Math.round(qty * rate * 100) / 100).toString();
        }
      } else if (field === 'totalAmount') {
        if (qty > 0 && total >= 0) {
          next.unitPrice = (Math.round((total / qty) * 100) / 100).toString();
        }
      }
      return next;
    });
  };

  const handleSaveAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!farmId || !adjustTarget || isSavingAdjust) return;

    const qty = Number(adjustForm.quantity);
    if (isNaN(qty) || qty <= 0) {
      setAdjustError(
        language === 'ne' ? 'कृपया ० भन्दा बढी मात्रा लेख्नुहोस्।' : 'Please enter a quantity greater than 0.'
      );
      return;
    }

    if (adjustMode === 'DEDUCT' && !adjustForm.reason.trim()) {
      setAdjustError(
        language === 'ne'
          ? 'स्टक घटाउनुको स्पष्ट कारण / विवरण लेख्नुहोस्।'
          : 'Please enter a reason/explanation for reducing stock.'
      );
      return;
    }

    setIsSavingAdjust(true);
    setAdjustError(null);

    try {
      await runTransaction(db, async (transaction) => {
        const itemRef = doc(db, 'inventory', adjustTarget.id);
        const itemSnap = await transaction.get(itemRef);
        if (!itemSnap.exists()) throw new Error('Item not found');

        const currentData = itemSnap.data() as InventoryItem;
        const prevStock = Math.max(0, Number(currentData.currentStock) || 0);
        const existingLots = normalizeItemLots(currentData, adjustForm.dateBS);

        if (adjustMode === 'DEDUCT' && qty > prevStock) {
          throw new Error(
            language === 'ne'
              ? `हाल स्टकमा रहेको (${prevStock} ${currentData.unit}) भन्दा बढी घटाउन मिल्दैन।`
              : `Cannot deduct more than available stock (${prevStock} ${currentData.unit}).`
          );
        }

        const resolvedReasonCat: InventoryLogReason =
          adjustMode === 'ADD' ? 'ADD' : adjustForm.reasonCategory;

        const logRef = doc(collection(db, 'inventoryLogs'));

        if (adjustMode === 'ADD') {
          const rateVal = Math.max(0, Number(adjustForm.unitPrice) || 0);
          const { updatedLots, newLotId, totalQty, totalValue, weightedAvgPrice } =
            addLotToInventory(
              existingLots,
              qty,
              rateVal,
              adjustForm.dateBS,
              adjustForm.reason.trim() ||
                (language === 'ne' ? 'स्टकमा थप गरियो' : 'Added to stock')
            );

          const updates: Record<string, any> = {
            currentStock: totalQty,
            addedStock: (Number(currentData.addedStock) || 0) + qty,
            unitPrice: weightedAvgPrice,
            totalStockValue: totalValue,
            lots: updatedLots,
          };
          if (adjustForm.expiryDateBS) {
            updates.expiryDateBS = adjustForm.expiryDateBS;
          }
          transaction.update(itemRef, updates);

          transaction.set(logRef, {
            farmId,
            itemId: adjustTarget.id,
            itemName: currentData.itemName,
            unit: currentData.unit,
            actionType: 'ADD',
            reasonCategory: 'ADD',
            quantity: qty,
            previousStock: prevStock,
            newStock: totalQty,
            dateBS: adjustForm.dateBS,
            reason:
              adjustForm.reason.trim() ||
              (language === 'ne' ? 'स्टकमा थप गरियो' : 'Added to stock'),
            unitPrice: rateVal,
            totalValue: Math.round(qty * rateVal * 100) / 100,
            lotId: newLotId,
            createdAt: Date.now(),
          });
        } else {
          if (adjustForm.selectedLotId !== 'FIFO') {
            const targetLot = existingLots.find((l) => l.id === adjustForm.selectedLotId);
            if (!targetLot || targetLot.remainingQty < qty - 1e-6) {
              throw new Error(
                language === 'ne'
                  ? `छानिएको मूल्य लटमा (${targetLot?.remainingQty || 0} ${currentData.unit}) मात्र बाँकी छ।`
                  : `Selected price lot only has ${targetLot?.remainingQty || 0} ${currentData.unit} remaining.`
              );
            }
          }

          const {
            updatedLots,
            deductions,
            totalDeductedValue,
            effectiveUnitPrice,
            totalQty,
            totalValue,
            weightedAvgPrice,
          } = deductFromInventoryLots(existingLots, qty, adjustForm.selectedLotId);

          const updates: Record<string, any> = {
            currentStock: totalQty,
            totalStockValue: totalValue,
            unitPrice: totalQty > 0 ? weightedAvgPrice : Number(currentData.unitPrice) || effectiveUnitPrice,
            lots: updatedLots,
          };

          if (resolvedReasonCat === 'USED') {
            updates.usedStock = (Number(currentData.usedStock) || 0) + qty;
          } else {
            updates.damagedLostStock = (Number(currentData.damagedLostStock) || 0) + qty;
          }

          transaction.update(itemRef, updates);

          const isLoss = resolvedReasonCat !== 'USED';
          transaction.set(logRef, {
            farmId,
            itemId: adjustTarget.id,
            itemName: currentData.itemName,
            unit: currentData.unit,
            actionType: 'DEDUCT',
            reasonCategory: resolvedReasonCat,
            quantity: qty,
            previousStock: prevStock,
            newStock: totalQty,
            dateBS: adjustForm.dateBS,
            reason: adjustForm.reason.trim(),
            unitPrice: effectiveUnitPrice,
            totalValue: totalDeductedValue,
            lossValue: isLoss ? totalDeductedValue : 0,
            lotDeductions: deductions,
            createdAt: Date.now(),
          });
        }
      });

      setFeedback({
        type: 'success',
        message:
          adjustMode === 'ADD'
            ? language === 'ne'
              ? 'नयाँ दर र मात्रा स्टकमा सफलतापूर्वक थपियो।'
              : 'Stock added with unit rate successfully.'
            : adjustForm.reasonCategory === 'USED'
            ? language === 'ne'
              ? 'प्रयोग / खपत मात्रा सफलतापूर्वक घटाइयो।'
              : 'Used/consumed stock recorded successfully.'
            : language === 'ne'
            ? 'क्षति / हराएको स्टक कारण सहित घटाइयो।'
            : 'Damaged/lost stock reduced with reason successfully.',
      });
      setIsAdjustModalOpen(false);
      setAdjustTarget(null);
    } catch (err: any) {
      console.error('Stock adjustment failed:', err);
      setAdjustError(
        err?.message || (language === 'ne' ? 'स्टक अद्यावधिक गर्न समस्या भयो।' : 'Failed to adjust stock.')
      );
    } finally {
      setIsSavingAdjust(false);
    }
  };

  // Revert a log entry safely (including exact lot restoration)
  const handleConfirmRevertLog = async () => {
    if (!confirmRevertLog || revertingLogId) return;
    const log = confirmRevertLog;
    if (log.reasonCategory === 'INITIAL') return;

    setRevertingLogId(log.id);
    setRevertError(null);

    try {
      await runTransaction(db, async (transaction) => {
        const itemRef = doc(db, 'inventory', log.itemId);
        const itemSnap = await transaction.get(itemRef);

        if (itemSnap.exists()) {
          const itemData = itemSnap.data() as InventoryItem;
          const curStock = Math.max(0, Number(itemData.currentStock) || 0);
          const qty = Number(log.quantity) || 0;
          let lots = normalizeItemLots(itemData, log.dateBS);

          if (log.actionType === 'ADD') {
            if (curStock < qty) {
              throw new Error(
                language === 'ne'
                  ? `हालको स्टक (${curStock} ${itemData.unit}) फिर्ता गर्नुपर्ने मात्रा (${qty}) भन्दा कम भएकोले यो इन्ट्री फिर्ता गर्न मिल्दैन।`
                  : `Cannot revert addition of ${qty} ${itemData.unit} because current stock is only ${curStock}.`
              );
            }

            if (log.lotId) {
              const targetLot = lots.find((l) => l.id === log.lotId);
              if (targetLot) {
                if (targetLot.remainingQty < qty - 1e-6) {
                  throw new Error(
                    language === 'ne'
                      ? 'यस मूल्य लटबाट पहिले नै केही सामान प्रयोग/घटाइएकोले यो थप इन्ट्री फिर्ता गर्न मिल्दैन।'
                      : 'Some stock from this price lot has already been deducted, so this addition cannot be reverted.'
                  );
                }
                lots = lots.filter((l) => l.id !== log.lotId);
              }
            }

            const summary = summarizeLots(lots, curStock - qty, Number(itemData.unitPrice) || 0);
            transaction.update(itemRef, {
              currentStock: lots.length > 0 ? summary.totalQty : Math.max(0, curStock - qty),
              addedStock: Math.max(0, (Number(itemData.addedStock) || 0) - qty),
              totalStockValue: summary.totalValue,
              unitPrice: summary.weightedAvgPrice,
              lots,
            });
          } else {
            if (Array.isArray(log.lotDeductions) && log.lotDeductions.length > 0) {
              log.lotDeductions.forEach((ded) => {
                const existing = lots.find((l) => l.id === ded.lotId);
                if (existing) {
                  existing.remainingQty =
                    Math.round((existing.remainingQty + ded.qty) * 10000) / 10000;
                } else {
                  lots.push({
                    id: ded.lotId,
                    unitPrice: ded.unitPrice,
                    initialQty: ded.qty,
                    remainingQty: ded.qty,
                    dateBS: log.dateBS,
                    notes: 'Restored Lot',
                    createdAt: Date.now(),
                  });
                }
              });
            } else {
              lots.push({
                id: `lot-restored-${Date.now()}`,
                unitPrice: Number(log.unitPrice) || Number(itemData.unitPrice) || 0,
                initialQty: qty,
                remainingQty: qty,
                dateBS: log.dateBS,
                notes: 'Restored Stock',
                createdAt: Date.now(),
              });
            }

            const summary = summarizeLots(lots, curStock + qty, Number(itemData.unitPrice) || 0);
            const updates: Record<string, any> = {
              currentStock: summary.totalQty,
              totalStockValue: summary.totalValue,
              unitPrice: summary.weightedAvgPrice,
              lots,
            };
            if (log.reasonCategory === 'USED') {
              updates.usedStock = Math.max(0, (Number(itemData.usedStock) || 0) - qty);
            } else {
              updates.damagedLostStock = Math.max(0, (Number(itemData.damagedLostStock) || 0) - qty);
            }
            transaction.update(itemRef, updates);
          }
        }

        transaction.delete(doc(db, 'inventoryLogs', log.id));
      });

      setConfirmRevertLog(null);
      setFeedback({
        type: 'success',
        message:
          language === 'ne'
            ? 'लग इन्ट्री फिर्ता गरियो र स्टक तथा दर मिलान भयो।'
            : 'Log entry reverted and stock/rates restored.',
      });
    } catch (err: any) {
      console.error('Revert log failed:', err);
      setRevertError(
        err?.message || (language === 'ne' ? 'फिर्ता गर्न सकिएन।' : 'Failed to revert entry.')
      );
    } finally {
      setRevertingLogId(null);
    }
  };

  // Delete item and its logs
  const handleConfirmDeleteItem = async () => {
    if (!deleteTargetItem || isDeletingItem) return;
    setIsDeletingItem(true);
    try {
      const batch = writeBatch(db);
      const relatedLogs = logs.filter((l) => l.itemId === deleteTargetItem.id);
      relatedLogs.forEach((l) => batch.delete(doc(db, 'inventoryLogs', l.id)));
      batch.delete(doc(db, 'inventory', deleteTargetItem.id));
      await batch.commit();

      if (historyItem?.id === deleteTargetItem.id) {
        setHistoryItem(null);
      }
      setDeleteTargetItem(null);
      setFeedback({
        type: 'success',
        message: language === 'ne' ? 'सामग्री र यसको इतिहास हटाइयो।' : 'Inventory item deleted.',
      });
    } catch (err) {
      console.error('Delete failed', err);
      setFeedback({
        type: 'error',
        message: language === 'ne' ? 'हटाउन समस्या भयो।' : 'Failed to delete item.',
      });
    } finally {
      setIsDeletingItem(false);
    }
  };

  const activeHistoryItem = historyItem
    ? inventory.find((i) => i.id === historyItem.id) || historyItem
    : null;
  const activeHistoryLogs = activeHistoryItem
    ? logs.filter((l) => l.itemId === activeHistoryItem.id)
    : [];

  // Compute live deduction preview for Adjust Modal
  const adjustPreview = useMemo(() => {
    if (!adjustTarget) return null;
    const cur = Math.max(0, Number(adjustTarget.currentStock) || 0);
    const qty = Math.max(0, Number(adjustForm.quantity) || 0);
    const lots = normalizeItemLots(adjustTarget);
    const activeLots = lots.filter((l) => l.remainingQty > 0);

    if (adjustMode === 'ADD') {
      const rate = Math.max(0, Number(adjustForm.unitPrice) || 0);
      const projectedQty = cur + qty;
      const curTotals = getItemTotals(adjustTarget);
      const addedVal = qty * rate;
      const projectedAvg =
        projectedQty > 0 ? Math.round(((curTotals.stockValue + addedVal) / projectedQty) * 100) / 100 : rate;
      return {
        cur,
        projectedQty,
        valueImpact: Math.round(addedVal * 100) / 100,
        projectedAvg,
        activeLots,
      };
    }

    let estDeductVal = 0;
    if (qty > 0 && qty <= cur) {
      try {
        const sim = deductFromInventoryLots(lots, qty, adjustForm.selectedLotId);
        estDeductVal = sim.totalDeductedValue;
      } catch {
        estDeductVal = 0;
      }
    }

    return {
      cur,
      projectedQty: Math.max(0, cur - qty),
      valueImpact: estDeductVal,
      projectedAvg: Number(adjustTarget.unitPrice) || 0,
      activeLots,
    };
  }, [adjustTarget, adjustMode, adjustForm, logs]);

  const editingItemHasMultipleLots = useMemo(() => {
    if (!editingId) return false;
    const target = inventory.find((i) => i.id === editingId);
    if (!target) return false;
    return getItemTotals(target).hasMultipleRates;
  }, [editingId, inventory]);

  return (
    <div className="space-y-6 pb-20 lg:pb-8">
      {/* Header + Quick Action Buttons */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-stone-800 tracking-tight flex items-center gap-2.5">
            <span className="p-2 rounded-xl bg-emerald-100 text-emerald-700">
              <Package size={22} />
            </span>
            <span>{t.inventory}</span>
          </h1>
          <p className="text-stone-500 text-sm mt-1">
            {t.inventorySubtitle || 'Track stock additions, usage, damaged/lost items with reasons & live balance'}
          </p>
        </div>

        <div className="flex flex-wrap gap-2 w-full lg:w-auto">
          {inventory.some((i) => i.currentStock > 0) && (
            <>
              <button
                onClick={() => openAdjustModal(null, 'DEDUCT', 'USED')}
                className="flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-3.5 py-2.5 bg-sky-600 text-white rounded-xl hover:bg-sky-700 font-semibold text-sm shadow-sm transition-colors"
              >
                <ClipboardList size={16} />
                <span>{t.useStockBtn || 'Use / Consume'}</span>
              </button>

              <button
                onClick={() => openAdjustModal(null, 'DEDUCT', 'DAMAGED')}
                className="flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-3.5 py-2.5 bg-rose-600 text-white rounded-xl hover:bg-rose-700 font-semibold text-sm shadow-sm transition-colors"
              >
                <PackageX size={16} />
                <span>{t.damageLossBtn || 'Damage / Loss'}</span>
              </button>
            </>
          )}

          <button
            onClick={() => {
              setFormData(initialForm);
              setEditingId(null);
              setItemError(null);
              setIsModalOpen(true);
            }}
            className="w-full sm:w-auto flex items-center justify-center gap-1.5 px-4 py-2.5 bg-emerald-600 text-white rounded-xl hover:bg-emerald-700 font-semibold text-sm shadow-sm transition-colors"
          >
            <Plus size={18} />
            <span>{t.addItem}</span>
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-sm font-medium ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? <CheckCircle2 size={18} /> : <AlertCircle size={18} />}
            <span>{feedback.message}</span>
          </div>
          <button onClick={() => setFeedback(null)} className="opacity-60 hover:opacity-100">
            <X size={16} />
          </button>
        </div>
      )}

      {/* 4 KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-stone-200 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-stone-500 mb-2">
            <span>{language === 'ne' ? 'जम्मा सामग्री र मौज्दात मूल्य' : 'Total Items & Stock Value'}</span>
            <Package size={18} className="text-emerald-600" />
          </div>
          <div className="text-2xl font-extrabold text-stone-800 tabular-nums">
            {formatNumber(summaryStats.totalItems)}{' '}
            <span className="text-sm font-semibold text-stone-500">
              {language === 'ne' ? 'प्रकार' : 'items'}
            </span>
          </div>
          <div className="text-xs text-emerald-700 font-semibold mt-1.5 tabular-nums">
            {language === 'ne' ? 'अनुमानित मूल्य: ' : 'Stock Value: '}
            {formatCurrency(summaryStats.totalStockValue)}
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-rose-200/80 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-rose-600 mb-2">
            <span>{t.damagedOrLost || 'Damaged / Lost'}</span>
            <PackageX size={18} className="text-rose-600" />
          </div>
          <div className="text-2xl font-extrabold text-rose-600 tabular-nums">
            {formatNumber(summaryStats.damageEventCount)}{' '}
            <span className="text-sm font-semibold text-rose-400">
              {language === 'ne' ? 'पटक रेकर्ड' : 'records'}
            </span>
          </div>
          <div className="text-xs text-stone-500 mt-1.5 tabular-nums">
            {summaryStats.totalLossValue > 0
              ? `${t.totalLossValue || 'Loss Value'}: ${formatCurrency(summaryStats.totalLossValue)}`
              : language === 'ne'
              ? `${formatNumber(summaryStats.itemsWithDamageCount)} सामग्रीमा क्षति`
              : `${summaryStats.itemsWithDamageCount} items affected`}
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-stone-200 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-stone-500 mb-2">
            <span>{t.usedStockLabel || 'Used / Consumed'}</span>
            <ClipboardList size={18} className="text-sky-600" />
          </div>
          <div className="text-2xl font-extrabold text-sky-700 tabular-nums">
            {formatNumber(summaryStats.usedEventCount)}{' '}
            <span className="text-sm font-semibold text-stone-500">
              {language === 'ne' ? 'पटक प्रयोग' : 'usage logs'}
            </span>
          </div>
          <div className="text-xs text-stone-500 mt-1.5 tabular-nums">
            {language === 'ne' ? 'जम्मा लग: ' : 'Total Logs: '}
            {formatNumber(logs.length)}
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-amber-200/80 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-amber-700 mb-2">
            <span>{t.lowStockAlerts || 'Low Stock Alerts'}</span>
            <AlertTriangle size={18} className="text-amber-600" />
          </div>
          <div className="text-2xl font-extrabold text-amber-600 tabular-nums">
            {formatNumber(summaryStats.lowStockCount)}
          </div>
          <div className="text-xs text-stone-500 mt-1.5 tabular-nums">
            {language === 'ne'
              ? `स्टक सकिएको: ${formatNumber(summaryStats.outOfStockCount)}`
              : `Out of Stock: ${summaryStats.outOfStockCount}`}
          </div>
        </div>
      </div>

      {/* 3 Tabs + Filters */}
      <div className="bg-white p-4 rounded-2xl border border-stone-200 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 pb-3">
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => setActiveTab('SUMMARY')}
              className={`px-4 py-2 rounded-xl text-sm font-semibold transition-colors flex items-center gap-2 ${
                activeTab === 'SUMMARY'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
              }`}
            >
              <Package size={16} />
              <span>{t.stockSummaryTab || 'Stock Summary'}</span>
            </button>

            <button
              onClick={() => setActiveTab('LOTS')}
              className={`px-4 py-2 rounded-xl text-sm font-semibold transition-colors flex items-center gap-2 ${
                activeTab === 'LOTS'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
              }`}
            >
              <Layers size={16} />
              <span>{t.priceLotsTab || 'Price Lots'}</span>
              <span
                className={`px-1.5 py-0.5 rounded-md text-xs tabular-nums ${
                  activeTab === 'LOTS' ? 'bg-indigo-500 text-white' : 'bg-stone-200 text-stone-700'
                }`}
              >
                {allActivePriceLots.length}
              </span>
            </button>

            <button
              onClick={() => setActiveTab('LOGS')}
              className={`px-4 py-2 rounded-xl text-sm font-semibold transition-colors flex items-center gap-2 ${
                activeTab === 'LOGS'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
              }`}
            >
              <History size={16} />
              <span>{t.adjustmentHistoryTab || 'Adjustment & Loss Log'}</span>
              <span
                className={`px-1.5 py-0.5 rounded-md text-xs tabular-nums ${
                  activeTab === 'LOGS' ? 'bg-emerald-500 text-white' : 'bg-stone-200 text-stone-700'
                }`}
              >
                {logs.length}
              </span>
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-stone-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                activeTab === 'LOGS'
                  ? language === 'ne'
                    ? 'सामान वा कारण खोज्नुहोस्...'
                    : 'Search item name or reason...'
                  : language === 'ne'
                  ? 'सामानको नाम वा वर्ग खोज्नुहोस्...'
                  : 'Search item name or category...'
              }
              className="w-full pl-9 pr-4 py-2 bg-stone-50 border border-stone-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
            />
          </div>

          {activeTab === 'SUMMARY' && (
            <>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="px-3.5 py-2 bg-stone-50 border border-stone-200 rounded-xl text-sm font-semibold text-stone-700 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              >
                <option value="ALL">{t.allCategories || 'All Categories'}</option>
                {inventoryCategories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as any)}
                className="px-3.5 py-2 bg-stone-50 border border-stone-200 rounded-xl text-sm font-semibold text-stone-700 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              >
                <option value="ALL">{language === 'ne' ? 'सबै अवस्था' : 'All Status'}</option>
                <option value="LOW_STOCK">{t.lowStock || 'Low Stock'}</option>
                <option value="HAS_LOSS">
                  {language === 'ne' ? 'बिग्रिएको / हराएको मात्र' : 'Has Damaged / Lost'}
                </option>
              </select>
            </>
          )}

          {activeTab === 'LOGS' && (
            <select
              value={logTypeFilter}
              onChange={(e) => setLogTypeFilter(e.target.value as any)}
              className="px-3.5 py-2 bg-stone-50 border border-stone-200 rounded-xl text-sm font-semibold text-stone-700 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            >
              <option value="ALL">{language === 'ne' ? 'सबै लग' : 'All Adjustments'}</option>
              <option value="LOSS">
                {language === 'ne' ? 'बिग्रिएको / हराएको / म्याद नाघेको' : 'Damaged / Lost / Expired'}
              </option>
              <option value="USED">{t.reasonUsed || 'Used / Consumed'}</option>
              <option value="ADD">{t.reasonPurchased || 'Added Stock'}</option>
            </select>
          )}
        </div>
      </div>

      {/* TAB 1: Stock Summary Table */}
      {activeTab === 'SUMMARY' && (
        <div className="bg-white rounded-2xl border border-stone-200 shadow-sm overflow-x-auto">
          {loading ? (
            <div className="p-12 flex justify-center">
              <div className="w-7 h-7 border-4 border-emerald-200 border-t-emerald-600 rounded-full animate-spin" />
            </div>
          ) : (
            <table className="w-full text-left border-collapse min-w-[1120px] [&_th]:border [&_th]:border-stone-200 [&_td]:border [&_td]:border-stone-200">
              <thead>
                <tr className="bg-stone-50 text-stone-600 font-semibold text-xs uppercase tracking-wider">
                  <th className="p-3 w-12 text-center">{t.sn}</th>
                  <th className="p-3">{t.itemName}</th>
                  <th className="p-3">{t.category}</th>
                  <th className="p-3 text-right">{t.totalStockHad || 'Total Had'}</th>
                  <th className="p-3 text-right text-rose-700">{t.damagedOrLost || 'Damaged / Lost'}</th>
                  <th className="p-3 text-right text-sky-700">{t.usedStockLabel || 'Used'}</th>
                  <th className="p-3 text-right text-emerald-700">{t.remainingInStock || 'In Stock Now'}</th>
                  <th className="p-3 text-center">{t.status}</th>
                  <th className="p-3 text-center">{t.actions}</th>
                </tr>
              </thead>
              <tbody className="text-sm">
                {filteredInventory.map((item, index) => {
                  const {
                    current,
                    damagedLost,
                    used,
                    totalHad,
                    unitPrice,
                    stockValue,
                    lossValue,
                    activeLots,
                    hasMultipleRates,
                    minRate,
                    maxRate,
                  } = getItemTotals(item);
                  const isOutOfStock = current <= 0;
                  const isLowStock = !isOutOfStock && current < (Number(item.minThreshold) || 0);

                  return (
                    <tr
                      key={item.id}
                      className={`hover:bg-stone-50/80 transition-colors ${
                        isOutOfStock ? 'bg-rose-50/30' : isLowStock ? 'bg-amber-50/20' : ''
                      }`}
                    >
                      <td className="p-3 text-center text-stone-500 tabular-nums">{index + 1}</td>
                      <td className="p-3">
                        <div className="font-semibold text-stone-800">{item.itemName}</div>
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-stone-500 mt-1">
                          {unitPrice > 0 && (
                            <span className="tabular-nums">
                              {hasMultipleRates
                                ? `${language === 'ne' ? 'औसत दर' : 'Avg Rate'}: ${formatCurrency(unitPrice)}/${item.unit}`
                                : `${formatCurrency(unitPrice)} / ${item.unit}`}
                            </span>
                          )}
                          {activeLots.length > 0 && (
                            <button
                              type="button"
                              onClick={() => setHistoryItem(item)}
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border font-semibold transition-colors ${
                                hasMultipleRates
                                  ? 'bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100'
                                  : 'bg-stone-100 text-stone-600 border-stone-200 hover:bg-stone-200'
                              }`}
                              title={language === 'ne' ? 'मूल्य लट र इतिहास हेर्नुहोस्' : 'View price lots & history'}
                            >
                              <Layers size={10} />
                              <span>
                                {hasMultipleRates
                                  ? `${activeLots.length} ${language === 'ne' ? 'लट' : 'lots'} (${formatCurrency(minRate)}–${formatCurrency(maxRate)})`
                                  : `${activeLots.length} ${language === 'ne' ? 'लट' : 'lot'}`}
                              </span>
                            </button>
                          )}
                          {item.expiryDateBS && <span>Exp: {formatDate(item.expiryDateBS)}</span>}
                        </div>
                      </td>
                      <td className="p-3 text-stone-600">
                        <div>{item.category}</div>
                        {item.subCategory && (
                          <div className="text-[11px] text-stone-400">{item.subCategory}</div>
                        )}
                      </td>
                      <td className="p-3 text-right font-semibold text-stone-700 tabular-nums whitespace-nowrap">
                        {formatNumber(totalHad)} {item.unit}
                      </td>
                      <td className="p-3 text-right tabular-nums whitespace-nowrap">
                        {damagedLost > 0 ? (
                          <div>
                            <span className="inline-flex px-2 py-0.5 rounded-md bg-rose-100 text-rose-700 font-bold text-xs">
                              -{formatNumber(damagedLost)} {item.unit}
                            </span>
                            {lossValue > 0 && (
                              <div className="text-[11px] text-rose-600 mt-0.5">
                                {formatCurrency(lossValue)}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-stone-400">0 {item.unit}</span>
                        )}
                      </td>
                      <td className="p-3 text-right tabular-nums whitespace-nowrap">
                        {used > 0 ? (
                          <span className="font-semibold text-sky-700">
                            {formatNumber(used)} {item.unit}
                          </span>
                        ) : (
                          <span className="text-stone-400">0 {item.unit}</span>
                        )}
                      </td>
                      <td className="p-3 text-right tabular-nums whitespace-nowrap">
                        <div
                          className={`font-extrabold ${
                            isOutOfStock || isLowStock ? 'text-rose-600' : 'text-emerald-700'
                          }`}
                        >
                          {formatNumber(current)} {item.unit}
                        </div>
                        {stockValue > 0 && (
                          <div className="text-[11px] font-semibold text-stone-600">
                            {formatCurrency(stockValue)}
                          </div>
                        )}
                        <div className="text-[10px] text-stone-400">
                          Min: {formatNumber(item.minThreshold)} {item.unit}
                        </div>
                      </td>
                      <td className="p-3 text-center whitespace-nowrap">
                        {isOutOfStock ? (
                          <span className="inline-flex px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-100 text-rose-700">
                            {t.outOfStock || 'Out of Stock'}
                          </span>
                        ) : isLowStock ? (
                          <span className="inline-flex px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-800">
                            {t.lowStock}
                          </span>
                        ) : (
                          <span className="inline-flex px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-700">
                            {t.safe}
                          </span>
                        )}
                      </td>
                      <td className="p-3 text-center whitespace-nowrap">
                        <div className="flex justify-center items-center gap-1">
                          <button
                            onClick={() => openAdjustModal(item, 'ADD', 'ADD')}
                            title={t.addStockBtn || 'Add Stock'}
                            className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-semibold bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors"
                          >
                            <Plus size={12} />
                            <span>{language === 'ne' ? 'थप' : 'Add'}</span>
                          </button>

                          <button
                            onClick={() => openAdjustModal(item, 'DEDUCT', 'USED')}
                            disabled={current <= 0}
                            title={t.useStockBtn || 'Use / Consume'}
                            className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-semibold bg-sky-50 text-sky-700 hover:bg-sky-100 border border-sky-200 rounded-lg transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            <ClipboardList size={12} />
                            <span>{language === 'ne' ? 'प्रयोग' : 'Use'}</span>
                          </button>

                          <button
                            onClick={() => openAdjustModal(item, 'DEDUCT', 'DAMAGED')}
                            disabled={current <= 0}
                            title={t.damageLossBtn || 'Damage / Loss'}
                            className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-semibold bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200 rounded-lg transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            <Minus size={12} />
                            <span>{language === 'ne' ? 'क्षति' : 'Loss'}</span>
                          </button>

                          <button
                            onClick={() => setHistoryItem(item)}
                            title={
                              language === 'ne'
                                ? 'मूल्य लट र इतिहास'
                                : 'Price Lots & Stock History'
                            }
                            className="p-1.5 text-stone-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors"
                          >
                            <History size={16} />
                          </button>

                          <button
                            onClick={() => openEdit(item)}
                            title={t.edit}
                            className="p-1.5 text-stone-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                          >
                            <Edit2 size={16} />
                          </button>

                          <button
                            onClick={() => setDeleteTargetItem(item)}
                            title={t.delete}
                            className="p-1.5 text-stone-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filteredInventory.length === 0 && (
                  <tr>
                    <td colSpan={9} className="p-8 text-center text-stone-500">
                      {t.noData}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* TAB 2: Price Lots Overview Table */}
      {activeTab === 'LOTS' && (
        <div className="bg-white rounded-2xl border border-stone-200 shadow-sm overflow-x-auto">
          <div className="p-3.5 bg-indigo-50/70 border-b border-indigo-100 text-xs text-indigo-800 font-medium flex items-center gap-2">
            <Layers size={15} />
            <span>
              {language === 'ne'
                ? 'यहाँ प्रत्येक सामग्रीको फरक-फरक खरिद दर (मूल्य लट) र बाँकी मात्रा देखिन्छ। तपाईंले चाहेको लटबाट सीधै प्रयोग वा क्षति घटाउन सक्नुहुन्छ।'
                : 'View all active stock batches grouped by purchase rate. You can directly record usage or loss from any specific price lot.'}
            </span>
          </div>
          <table className="w-full text-left border-collapse min-w-[950px] [&_th]:border [&_th]:border-stone-200 [&_td]:border [&_td]:border-stone-200">
            <thead>
              <tr className="bg-stone-50 text-stone-600 font-semibold text-xs uppercase tracking-wider">
                <th className="p-3 w-12 text-center">{t.sn}</th>
                <th className="p-3">{t.itemName}</th>
                <th className="p-3 whitespace-nowrap">{t.dateBS}</th>
                <th className="p-3 text-right">{language === 'ne' ? 'खरिद दर (प्रति एकाइ)' : 'Unit Rate'}</th>
                <th className="p-3 text-right">{language === 'ne' ? 'सुरुको मात्रा' : 'Initial Qty'}</th>
                <th className="p-3 text-right text-emerald-700">{language === 'ne' ? 'लटमा बाँकी' : 'Lot Remaining'}</th>
                <th className="p-3 text-right">{language === 'ne' ? 'बाँकी मूल्य' : 'Remaining Value'}</th>
                <th className="p-3">{t.notes}</th>
                <th className="p-3 text-center">{t.actions}</th>
              </tr>
            </thead>
            <tbody className="text-sm">
              {allActivePriceLots.map(({ item, lot, currentValue }, idx) => (
                <tr key={`${item.id}-${lot.id}`} className="hover:bg-stone-50/80 transition-colors">
                  <td className="p-3 text-center text-stone-500 tabular-nums">{idx + 1}</td>
                  <td className="p-3">
                    <div className="font-semibold text-stone-800">{item.itemName}</div>
                    <div className="text-[11px] text-stone-400">{item.category}</div>
                  </td>
                  <td className="p-3 text-stone-600 whitespace-nowrap">
                    {lot.dateBS ? formatDate(lot.dateBS) : '—'}
                  </td>
                  <td className="p-3 text-right font-bold text-indigo-700 tabular-nums whitespace-nowrap">
                    {formatCurrency(lot.unitPrice)} / {item.unit}
                  </td>
                  <td className="p-3 text-right text-stone-500 tabular-nums whitespace-nowrap">
                    {formatNumber(lot.initialQty)} {item.unit}
                  </td>
                  <td className="p-3 text-right font-extrabold text-emerald-700 tabular-nums whitespace-nowrap">
                    {formatNumber(lot.remainingQty)} {item.unit}
                  </td>
                  <td className="p-3 text-right font-semibold text-stone-800 tabular-nums whitespace-nowrap">
                    {formatCurrency(currentValue)}
                  </td>
                  <td className="p-3 text-stone-600 text-xs max-w-[200px] truncate">
                    {lot.notes || '—'}
                  </td>
                  <td className="p-3 text-center whitespace-nowrap">
                    <div className="flex justify-center items-center gap-1.5">
                      <button
                        onClick={() => openAdjustModal(item, 'DEDUCT', 'USED', lot.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold bg-sky-50 text-sky-700 hover:bg-sky-100 border border-sky-200 rounded-lg"
                      >
                        <ClipboardList size={12} />
                        <span>{language === 'ne' ? 'प्रयोग' : 'Use'}</span>
                      </button>
                      <button
                        onClick={() => openAdjustModal(item, 'DEDUCT', 'DAMAGED', lot.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200 rounded-lg"
                      >
                        <Minus size={12} />
                        <span>{language === 'ne' ? 'क्षति' : 'Loss'}</span>
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {allActivePriceLots.length === 0 && (
                <tr>
                  <td colSpan={9} className="p-8 text-center text-stone-500">
                    {t.noData}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 3: Adjustment & Loss History Log Table */}
      {activeTab === 'LOGS' && (
        <div className="bg-white rounded-2xl border border-stone-200 shadow-sm overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[1000px] [&_th]:border [&_th]:border-stone-200 [&_td]:border [&_td]:border-stone-200">
            <thead>
              <tr className="bg-stone-50 text-stone-600 font-semibold text-xs uppercase tracking-wider">
                <th className="p-3 w-12 text-center">{t.sn}</th>
                <th className="p-3 whitespace-nowrap">{t.dateBS}</th>
                <th className="p-3">{t.itemName}</th>
                <th className="p-3">{t.reasonType || 'Type'}</th>
                <th className="p-3">{t.reasonDetailsLabel || 'Reason'}</th>
                <th className="p-3 text-right">{t.previousStockLabel || 'Previous'}</th>
                <th className="p-3 text-right">{t.changeQtyLabel || 'Change'}</th>
                <th className="p-3 text-right">{language === 'ne' ? 'दर / रकम' : 'Rate / Value'}</th>
                <th className="p-3 text-right">{t.newStockLabel || 'Remaining'}</th>
                <th className="p-3 text-center">{t.actions}</th>
              </tr>
            </thead>
            <tbody className="text-sm">
              {filteredLogs.map((log, index) => {
                const badge = getReasonBadge(log.reasonCategory);
                const isAdd = log.actionType === 'ADD';
                const val = Number(log.totalValue) || Number(log.lossValue) || (Number(log.unitPrice) || 0) * log.quantity;
                return (
                  <tr key={log.id} className="hover:bg-stone-50/80 transition-colors">
                    <td className="p-3 text-center text-stone-500 tabular-nums">{index + 1}</td>
                    <td className="p-3 text-stone-600 whitespace-nowrap">{formatDate(log.dateBS)}</td>
                    <td className="p-3 font-semibold text-stone-800">{log.itemName}</td>
                    <td className="p-3 whitespace-nowrap">
                      <span
                        className={`inline-flex px-2.5 py-0.5 rounded-md text-xs font-semibold border ${badge.cls}`}
                      >
                        {badge.label}
                      </span>
                    </td>
                    <td className="p-3 text-stone-700 max-w-xs">{log.reason}</td>
                    <td className="p-3 text-right text-stone-500 tabular-nums whitespace-nowrap">
                      {formatNumber(log.previousStock)} {log.unit}
                    </td>
                    <td
                      className={`p-3 text-right font-bold tabular-nums whitespace-nowrap ${
                        isAdd ? 'text-emerald-700' : 'text-rose-600'
                      }`}
                    >
                      {isAdd ? '+' : '-'}
                      {formatNumber(log.quantity)} {log.unit}
                    </td>
                    <td className="p-3 text-right tabular-nums whitespace-nowrap">
                      {Number(log.unitPrice) > 0 || val > 0 ? (
                        <div>
                          <div className="font-semibold text-stone-800">
                            {formatCurrency(val)}
                          </div>
                          {Number(log.unitPrice) > 0 && (
                            <div className="text-[11px] text-stone-500">
                              @ {formatCurrency(Number(log.unitPrice))}/{log.unit}
                            </div>
                          )}
                        </div>
                      ) : (
                        <span className="text-stone-400">—</span>
                      )}
                    </td>
                    <td className="p-3 text-right font-semibold text-stone-800 tabular-nums whitespace-nowrap">
                      {formatNumber(log.newStock)} {log.unit}
                    </td>
                    <td className="p-3 text-center whitespace-nowrap">
                      {log.reasonCategory !== 'INITIAL' ? (
                        <button
                          onClick={() => {
                            setRevertError(null);
                            setConfirmRevertLog(log);
                          }}
                          title={t.revertAdjustment || 'Undo'}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-stone-600 hover:text-rose-700 hover:bg-rose-50 border border-stone-200 rounded-lg transition-colors"
                        >
                          <RotateCcw size={13} />
                          <span>{language === 'ne' ? 'फिर्ता' : 'Undo'}</span>
                        </button>
                      ) : (
                        <span className="text-xs text-stone-400">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
              {filteredLogs.length === 0 && (
                <tr>
                  <td colSpan={10} className="p-8 text-center text-stone-500">
                    {t.noData}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* MODAL 1: Add / Edit Inventory Item */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-stone-900/50 flex items-center justify-center p-3 sm:p-4 z-50">
          <div className="bg-white rounded-2xl w-full max-w-2xl max-h-[92dvh] flex flex-col shadow-xl overflow-hidden">
            <div className="flex justify-between items-center p-4 sm:p-6 border-b border-stone-100 shrink-0">
              <h2 className="text-lg sm:text-xl font-bold text-stone-800">
                {editingId ? t.edit : t.addItem}
              </h2>
              <button
                onClick={() => setIsModalOpen(false)}
                className="text-stone-400 hover:text-stone-600 p-1"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-4 sm:p-6 space-y-4 overflow-y-auto flex-1">
              {itemError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm font-medium flex items-center gap-2">
                  <AlertCircle size={16} />
                  <span>{itemError}</span>
                </div>
              )}

              {editingId && editingItemHasMultipleLots && (
                <div className="p-3 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-800 text-xs font-medium leading-relaxed">
                  {language === 'ne'
                    ? 'यो सामग्री फरक-फरक दरका धेरै लटहरूमा रहेकोले हालको स्टक र औसत दर लट अनुसार स्वतः गणना हुन्छ। नयाँ दरमा थप्न "+ थप" र घटाउन "प्रयोग" वा "क्षति" बटन प्रयोग गर्नुहोस्।'
                    : 'This item has multiple price lots. Current stock & weighted average rate are managed per lot — use "+ Add", "Use", or "Loss" buttons to adjust quantities at specific rates.'}
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-stone-700 mb-1">
                  {t.itemName}
                </label>
                <input
                  type="text"
                  value={formData.itemName}
                  onChange={(e) => setFormData({ ...formData, itemName: e.target.value })}
                  required
                  className="w-full px-4 py-2 bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <CategorySelect
                type="INVENTORY"
                selectedCategoryName={formData.category}
                selectedSubCategoryName={formData.subCategory}
                onCategoryChange={(val) => setFormData((prev) => ({ ...prev, category: val }))}
                onSubCategoryChange={(val) =>
                  setFormData((prev) => ({ ...prev, subCategory: val }))
                }
                required
              />

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-sm font-medium text-stone-700 mb-1">
                    {t.currentStock}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={formData.currentStock}
                    disabled={editingItemHasMultipleLots}
                    onChange={(e) => setFormData({ ...formData, currentStock: e.target.value })}
                    required
                    className="w-full px-4 py-2 border border-stone-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:bg-stone-100 disabled:text-stone-500"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-stone-700 mb-1">{t.unit}</label>
                  <select
                    value={formData.unit}
                    onChange={(e) => setFormData({ ...formData, unit: e.target.value })}
                    required
                    className="w-full px-4 py-2 bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    <option value="kg">kg</option>
                    <option value="liter">liter</option>
                    <option value="pieces">pieces</option>
                    <option value="bags">bags</option>
                    <option value="packets">packets</option>
                    <option value="bottles">bottles</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-stone-700 mb-1">
                    {t.minThreshold}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={formData.minThreshold}
                    onChange={(e) => setFormData({ ...formData, minThreshold: e.target.value })}
                    required
                    className="w-full px-4 py-2 border border-stone-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-stone-700 mb-1">
                    {t.unitPrice} ({language === 'ne' ? 'ऐच्छिक' : 'Optional'})
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={formData.unitPrice}
                    disabled={editingItemHasMultipleLots}
                    onChange={(e) => setFormData({ ...formData, unitPrice: e.target.value })}
                    className="w-full px-4 py-2 border border-stone-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:bg-stone-100 disabled:text-stone-500"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-stone-700 mb-1">
                    {t.expiryDate} ({language === 'ne' ? 'ऐच्छिक' : 'Optional'})
                  </label>
                  <NepaliDatePicker
                    value={formData.expiryDateBS}
                    onChange={(val) => setFormData({ ...formData, expiryDateBS: val })}
                  />
                </div>
              </div>

              <div className="pt-4 flex justify-end space-x-3">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-5 py-2.5 text-stone-600 font-medium hover:bg-stone-100 rounded-xl transition-colors"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  disabled={isSavingItem}
                  className="flex items-center space-x-2 px-5 py-2.5 bg-emerald-600 text-white font-medium hover:bg-emerald-700 rounded-xl transition-colors disabled:opacity-60"
                >
                  <Save size={18} />
                  <span>{isSavingItem ? t.saving || 'Saving...' : t.saveEntry}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: Add, Use, or Deduct Stock (with Variable Rates / Price Lots & Reason) */}
      {isAdjustModalOpen && adjustTarget && adjustPreview && (
        <div className="fixed inset-0 bg-stone-900/50 flex items-center justify-center p-3 sm:p-4 z-50">
          <div className="bg-white rounded-2xl w-full max-w-xl max-h-[92dvh] flex flex-col shadow-xl overflow-hidden">
            <div className="flex justify-between items-center p-4 sm:p-5 border-b border-stone-100 shrink-0">
              <div>
                <h2 className="text-lg font-bold text-stone-800 flex items-center gap-2">
                  {adjustMode === 'ADD' ? (
                    <span className="p-1.5 rounded-lg bg-emerald-100 text-emerald-700">
                      <Plus size={18} />
                    </span>
                  ) : adjustForm.reasonCategory === 'USED' ? (
                    <span className="p-1.5 rounded-lg bg-sky-100 text-sky-700">
                      <ClipboardList size={18} />
                    </span>
                  ) : (
                    <span className="p-1.5 rounded-lg bg-rose-100 text-rose-700">
                      <Minus size={18} />
                    </span>
                  )}
                  <span>
                    {adjustMode === 'ADD'
                      ? t.addStockBtn || 'Add Stock'
                      : adjustForm.reasonCategory === 'USED'
                      ? t.useStockBtn || 'Use / Consume Stock'
                      : t.deductStockBtn || 'Deduct / Record Loss'}
                  </span>
                </h2>
                <p className="text-xs text-stone-500 mt-0.5 font-medium">{adjustTarget.itemName}</p>
              </div>
              <button
                onClick={() => {
                  setIsAdjustModalOpen(false);
                  setAdjustTarget(null);
                }}
                className="text-stone-400 hover:text-stone-600 p-1"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSaveAdjustment} className="p-4 sm:p-6 space-y-4 overflow-y-auto flex-1">
              {/* Item Selector (always lets you switch items cleanly) */}
              <div>
                <label className="block text-xs font-semibold text-stone-600 mb-1">
                  {t.selectItemLabel || 'Select Stock Item'}
                </label>
                <select
                  value={adjustTarget.id}
                  onChange={(e) => handleSelectAdjustItem(e.target.value)}
                  className="w-full px-3.5 py-2 bg-stone-50 border border-stone-200 rounded-xl text-sm font-semibold text-stone-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  {inventory.map((item) => (
                    <option
                      key={item.id}
                      value={item.id}
                      disabled={adjustMode === 'DEDUCT' && item.currentStock <= 0}
                    >
                      {item.itemName} ({formatNumber(item.currentStock)} {item.unit})
                    </option>
                  ))}
                </select>
              </div>

              {/* Mode Switcher */}
              <div className="grid grid-cols-3 gap-1.5 p-1 bg-stone-100 rounded-xl">
                <button
                  type="button"
                  onClick={() => {
                    setAdjustMode('ADD');
                    setAdjustForm((prev) => ({ ...prev, reasonCategory: 'ADD', reason: '' }));
                    setAdjustError(null);
                  }}
                  className={`py-2 rounded-lg text-xs sm:text-sm font-semibold transition-all flex items-center justify-center gap-1 ${
                    adjustMode === 'ADD'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  <Plus size={14} />
                  <span>{language === 'ne' ? 'स्टक थप' : 'Add'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAdjustMode('DEDUCT');
                    setAdjustForm((prev) => ({
                      ...prev,
                      reasonCategory: 'USED',
                      reason: '',
                    }));
                    setAdjustError(null);
                  }}
                  className={`py-2 rounded-lg text-xs sm:text-sm font-semibold transition-all flex items-center justify-center gap-1 ${
                    adjustMode === 'DEDUCT' && adjustForm.reasonCategory === 'USED'
                      ? 'bg-sky-600 text-white shadow-xs'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  <ClipboardList size={14} />
                  <span>{language === 'ne' ? 'प्रयोग / खपत' : 'Use'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAdjustMode('DEDUCT');
                    setAdjustForm((prev) => ({
                      ...prev,
                      reasonCategory: 'DAMAGED',
                      reason: '',
                    }));
                    setAdjustError(null);
                  }}
                  className={`py-2 rounded-lg text-xs sm:text-sm font-semibold transition-all flex items-center justify-center gap-1 ${
                    adjustMode === 'DEDUCT' && adjustForm.reasonCategory !== 'USED'
                      ? 'bg-rose-600 text-white shadow-xs'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  <PackageX size={14} />
                  <span>{language === 'ne' ? 'क्षति / हरायो' : 'Loss'}</span>
                </button>
              </div>

              {/* Live Stock & Valuation Preview Strip */}
              <div
                className={`p-3.5 rounded-xl border flex flex-wrap items-center justify-between gap-2 text-sm ${
                  adjustMode === 'ADD'
                    ? 'bg-emerald-50/70 border-emerald-200'
                    : adjustForm.reasonCategory === 'USED'
                    ? 'bg-sky-50/70 border-sky-200'
                    : 'bg-rose-50/70 border-rose-200'
                }`}
              >
                <div>
                  <span className="text-stone-600 text-xs block">
                    {t.remainingInStock || 'Current Stock'}
                  </span>
                  <span className="font-bold text-stone-800 tabular-nums">
                    {formatNumber(adjustPreview.cur)} {adjustTarget.unit}
                  </span>
                </div>
                <div className="text-stone-400 font-bold">→</div>
                <div>
                  <span className="text-stone-600 text-xs block">
                    {adjustMode === 'ADD'
                      ? language === 'ne'
                        ? 'थपेपछि जम्मा'
                        : 'After Addition'
                      : language === 'ne'
                      ? 'घटाएपछि बाँकी'
                      : 'After Deduction'}
                  </span>
                  <span
                    className={`font-extrabold tabular-nums ${
                      adjustMode === 'ADD'
                        ? 'text-emerald-700'
                        : adjustForm.reasonCategory === 'USED'
                        ? 'text-sky-700'
                        : 'text-rose-700'
                    }`}
                  >
                    {formatNumber(adjustPreview.projectedQty)} {adjustTarget.unit}
                  </span>
                </div>
                {adjustPreview.valueImpact > 0 && (
                  <div className="text-right">
                    <span className="text-stone-600 text-xs block">
                      {adjustMode === 'ADD'
                        ? language === 'ne'
                          ? 'खरिद मूल्य'
                          : 'Added Value'
                        : adjustForm.reasonCategory === 'USED'
                        ? language === 'ne'
                          ? 'प्रयोग मूल्य'
                          : 'Usage Value'
                        : t.totalLossValue || 'Est. Loss'}
                    </span>
                    <span
                      className={`font-bold tabular-nums ${
                        adjustMode === 'ADD'
                          ? 'text-emerald-700'
                          : adjustForm.reasonCategory === 'USED'
                          ? 'text-sky-700'
                          : 'text-rose-700'
                      }`}
                    >
                      {formatCurrency(adjustPreview.valueImpact)}
                    </span>
                  </div>
                )}
              </div>

              {adjustError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm font-medium flex items-center gap-2">
                  <AlertCircle size={16} />
                  <span>{adjustError}</span>
                </div>
              )}

              {/* Deduction Reason Category (shown when deducting) */}
              {adjustMode === 'DEDUCT' && (
                <div>
                  <label className="block text-sm font-semibold text-stone-700 mb-2">
                    {t.reasonType || 'Reason Type'} *
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {(
                      [
                        { id: 'USED', label: t.reasonUsed || 'Used / Consumed' },
                        { id: 'DAMAGED', label: t.reasonDamaged || 'Damaged' },
                        { id: 'LOST', label: t.reasonLost || 'Lost / Missing' },
                        { id: 'EXPIRED', label: t.reasonExpired || 'Expired' },
                        { id: 'OTHER_DEDUCT', label: t.reasonOther || 'Other' },
                      ] as const
                    ).map((opt) => {
                      const active = adjustForm.reasonCategory === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            setAdjustForm((prev) => ({ ...prev, reasonCategory: opt.id }))
                          }
                          className={`px-3 py-2 rounded-xl text-xs font-semibold border text-left transition-colors ${
                            active
                              ? opt.id === 'USED'
                                ? 'bg-sky-600 text-white border-sky-600'
                                : 'bg-rose-600 text-white border-rose-600'
                              : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Always show Price Lot selector when deducting & at least 1 lot exists */}
              {adjustMode === 'DEDUCT' && adjustPreview.activeLots.length >= 1 && (
                <div>
                  <label className="block text-sm font-semibold text-stone-700 mb-1 flex items-center gap-1.5">
                    <Layers size={14} className="text-indigo-600" />
                    <span>
                      {language === 'ne'
                        ? 'कुन मूल्य लट (दर) बाट घटाउने?'
                        : 'Select Price Lot / Rate to Deduct From'}
                    </span>
                  </label>
                  <select
                    value={adjustForm.selectedLotId}
                    onChange={(e) =>
                      setAdjustForm((prev) => ({ ...prev, selectedLotId: e.target.value }))
                    }
                    className="w-full px-3.5 py-2 bg-indigo-50/50 border border-indigo-200 rounded-xl text-sm font-medium text-stone-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="FIFO">
                      {language === 'ne'
                        ? 'स्वतः पहिले आएको पहिले (FIFO - पुरानो दरबाट)'
                        : 'Auto (FIFO — Oldest Lot First)'}
                    </option>
                    {adjustPreview.activeLots.map((lot) => (
                      <option key={lot.id} value={lot.id}>
                        {lot.dateBS ? `${formatDate(lot.dateBS)} · ` : ''}
                        {language === 'ne' ? 'दर' : 'Rate'}: {formatCurrency(lot.unitPrice)}/{adjustTarget.unit} ·{' '}
                        {language === 'ne' ? 'बाँकी' : 'Rem'}: {formatNumber(lot.remainingQty)} {adjustTarget.unit}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Quantity & Date */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-stone-700 mb-1">
                    {language === 'ne'
                      ? `मात्रा (${adjustTarget.unit})`
                      : `Quantity (${adjustTarget.unit})`}{' '}
                    *
                  </label>
                  <input
                    type="number"
                    min="0.01"
                    step="any"
                    max={adjustMode === 'DEDUCT' ? adjustTarget.currentStock : undefined}
                    value={adjustForm.quantity}
                    onChange={(e) => handleAddPricingChange('quantity', e.target.value)}
                    placeholder="0"
                    required
                    className="w-full px-4 py-2 border border-stone-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-stone-700 mb-1">
                    {t.dateBS} *
                  </label>
                  <NepaliDatePicker
                    value={adjustForm.dateBS}
                    onChange={(val) => setAdjustForm((prev) => ({ ...prev, dateBS: val }))}
                  />
                </div>
              </div>

              {/* Existing Price Lots preview + Variable Unit Price in ADD mode */}
              {adjustMode === 'ADD' && (
                <div className="p-3.5 rounded-xl bg-indigo-50/50 border border-indigo-200/80 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-indigo-800 flex items-center gap-1.5">
                      <Layers size={14} />
                      <span>
                        {language === 'ne'
                          ? 'यो पटकको खरिद दर / नयाँ मूल्य लट'
                          : 'Purchase Rate / New Price Lot'}
                      </span>
                    </span>
                    {adjustPreview.activeLots.length > 0 && (
                      <span className="text-[11px] font-semibold text-indigo-700">
                        {language === 'ne'
                          ? `हाल ${adjustPreview.activeLots.length} लट सक्रिय`
                          : `${adjustPreview.activeLots.length} active lot(s)`}
                      </span>
                    )}
                  </div>

                  {adjustPreview.activeLots.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {adjustPreview.activeLots.map((lot) => (
                        <span
                          key={lot.id}
                          className="text-[11px] px-2 py-0.5 rounded-md bg-white border border-indigo-200 text-stone-700 tabular-nums"
                        >
                          {formatNumber(lot.remainingQty)} {adjustTarget.unit} @ {formatCurrency(lot.unitPrice)}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-stone-600 mb-1">
                        {t.unitPrice} (/{adjustTarget.unit})
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={adjustForm.unitPrice}
                        onChange={(e) => handleAddPricingChange('unitPrice', e.target.value)}
                        placeholder="0"
                        className="w-full px-3 py-2 bg-white border border-stone-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-stone-600 mb-1">
                        {language === 'ne' ? 'जम्मा रकम (Rs.)' : 'Total Cost (Rs.)'}
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={adjustForm.totalAmount}
                        onChange={(e) => handleAddPricingChange('totalAmount', e.target.value)}
                        placeholder="0"
                        className="w-full px-3 py-2 bg-white border border-stone-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-stone-600 mb-1">
                        {t.expiryDate}
                      </label>
                      <NepaliDatePicker
                        value={adjustForm.expiryDateBS}
                        onChange={(val) =>
                          setAdjustForm((prev) => ({ ...prev, expiryDateBS: val }))
                        }
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Reason / Notes with quick chips */}
              <div>
                <label className="block text-sm font-medium text-stone-700 mb-1.5">
                  {t.reasonDetailsLabel || 'Reason / Explanation'}{' '}
                  {adjustMode === 'DEDUCT' ? '*' : `(${language === 'ne' ? 'ऐच्छिक' : 'Optional'})`}
                </label>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {quickReasonChips.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => setAdjustForm((prev) => ({ ...prev, reason: chip }))}
                      className={`px-2.5 py-1 rounded-lg text-xs border transition-colors ${
                        adjustForm.reason === chip
                          ? 'bg-stone-800 text-white border-stone-800'
                          : 'bg-stone-50 text-stone-600 border-stone-200 hover:bg-stone-100'
                      }`}
                    >
                      {chip}
                    </button>
                  ))}
                </div>
                <textarea
                  rows={2}
                  value={adjustForm.reason}
                  onChange={(e) =>
                    setAdjustForm((prev) => ({ ...prev, reason: e.target.value }))
                  }
                  placeholder={
                    t.reasonDetailsPlaceholder ||
                    'Explain why stock is being adjusted...'
                  }
                  required={adjustMode === 'DEDUCT'}
                  className="w-full px-3.5 py-2 border border-stone-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="pt-2 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setIsAdjustModalOpen(false);
                    setAdjustTarget(null);
                  }}
                  className="px-5 py-2.5 text-stone-600 font-medium hover:bg-stone-100 rounded-xl transition-colors"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  disabled={isSavingAdjust}
                  className={`flex items-center gap-2 px-5 py-2.5 text-white font-semibold rounded-xl transition-colors disabled:opacity-60 ${
                    adjustMode === 'ADD'
                      ? 'bg-emerald-600 hover:bg-emerald-700'
                      : adjustForm.reasonCategory === 'USED'
                      ? 'bg-sky-600 hover:bg-sky-700'
                      : 'bg-rose-600 hover:bg-rose-700'
                  }`}
                >
                  <Save size={17} />
                  <span>
                    {isSavingAdjust
                      ? t.saving || 'Saving...'
                      : adjustMode === 'ADD'
                      ? t.addStockBtn || 'Add Stock'
                      : adjustForm.reasonCategory === 'USED'
                      ? language === 'ne'
                        ? 'प्रयोग दर्ता गर्नुहोस्'
                        : 'Record Usage'
                      : language === 'ne'
                      ? 'घटाएर सुरक्षित गर्नुहोस्'
                      : 'Confirm Deduction'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: Per-Item Stock History & Price Lots Modal */}
      {activeHistoryItem && (
        <div className="fixed inset-0 bg-stone-900/50 flex items-center justify-center p-3 sm:p-4 z-50">
          <div className="bg-white rounded-2xl w-full max-w-4xl max-h-[90dvh] flex flex-col shadow-xl overflow-hidden">
            <div className="flex flex-wrap justify-between items-center gap-3 p-4 sm:p-5 border-b border-stone-100 shrink-0">
              <div>
                <h2 className="text-lg font-bold text-stone-800 flex items-center gap-2">
                  <History size={20} className="text-indigo-600" />
                  <span>
                    {activeHistoryItem.itemName} — {t.stockHistory || 'Stock History'}
                  </span>
                </h2>
                <p className="text-xs text-stone-500 mt-0.5">{activeHistoryItem.category}</p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    const target = activeHistoryItem;
                    setHistoryItem(null);
                    openAdjustModal(target, 'ADD', 'ADD');
                  }}
                  className="px-3 py-1.5 text-xs font-semibold bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 flex items-center gap-1"
                >
                  <Plus size={14} />
                  <span>{language === 'ne' ? 'थप' : 'Add'}</span>
                </button>
                <button
                  onClick={() => {
                    const target = activeHistoryItem;
                    setHistoryItem(null);
                    openAdjustModal(target, 'DEDUCT', 'USED');
                  }}
                  disabled={activeHistoryItem.currentStock <= 0}
                  className="px-3 py-1.5 text-xs font-semibold bg-sky-600 text-white rounded-lg hover:bg-sky-700 flex items-center gap-1 disabled:opacity-40"
                >
                  <ClipboardList size={14} />
                  <span>{language === 'ne' ? 'प्रयोग' : 'Use'}</span>
                </button>
                <button
                  onClick={() => {
                    const target = activeHistoryItem;
                    setHistoryItem(null);
                    openAdjustModal(target, 'DEDUCT', 'DAMAGED');
                  }}
                  disabled={activeHistoryItem.currentStock <= 0}
                  className="px-3 py-1.5 text-xs font-semibold bg-rose-600 text-white rounded-lg hover:bg-rose-700 flex items-center gap-1 disabled:opacity-40"
                >
                  <Minus size={14} />
                  <span>{language === 'ne' ? 'क्षति' : 'Loss'}</span>
                </button>
                <button
                  onClick={() => setHistoryItem(null)}
                  className="text-stone-400 hover:text-stone-600 p-1 ml-1"
                >
                  <X size={20} />
                </button>
              </div>
            </div>

            {/* 4 Mini Summary Pills */}
            {(() => {
              const { totalHad, damagedLost, used, current, stockValue, unitPrice } =
                getItemTotals(activeHistoryItem);
              return (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 bg-stone-50 border-b border-stone-200 shrink-0">
                  <div className="bg-white p-3 rounded-xl border border-stone-200">
                    <div className="text-[11px] font-semibold text-stone-500">
                      {t.totalStockHad || 'Total Had'}
                    </div>
                    <div className="text-base font-bold text-stone-800 tabular-nums mt-0.5">
                      {formatNumber(totalHad)} {activeHistoryItem.unit}
                    </div>
                  </div>
                  <div className="bg-white p-3 rounded-xl border border-rose-200">
                    <div className="text-[11px] font-semibold text-rose-600">
                      {t.damagedOrLost || 'Damaged / Lost'}
                    </div>
                    <div className="text-base font-bold text-rose-600 tabular-nums mt-0.5">
                      {formatNumber(damagedLost)} {activeHistoryItem.unit}
                    </div>
                  </div>
                  <div className="bg-white p-3 rounded-xl border border-sky-200">
                    <div className="text-[11px] font-semibold text-sky-700">
                      {t.usedStockLabel || 'Used'}
                    </div>
                    <div className="text-base font-bold text-sky-700 tabular-nums mt-0.5">
                      {formatNumber(used)} {activeHistoryItem.unit}
                    </div>
                  </div>
                  <div className="bg-white p-3 rounded-xl border border-emerald-200">
                    <div className="text-[11px] font-semibold text-emerald-700">
                      {t.remainingInStock || 'In Stock Now'}
                    </div>
                    <div className="text-base font-extrabold text-emerald-700 tabular-nums mt-0.5">
                      {formatNumber(current)} {activeHistoryItem.unit}
                    </div>
                    {stockValue > 0 && (
                      <div className="text-[11px] text-stone-500 tabular-nums">
                        {formatCurrency(stockValue)} ({language === 'ne' ? 'औसत' : 'Avg'}: {formatCurrency(unitPrice)})
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}

            <div className="flex-1 overflow-auto p-4 space-y-5">
              {/* Active Stock Lots by Price */}
              {(() => {
                const { activeLots, stockValue, unitPrice, current } = getItemTotals(activeHistoryItem);
                if (activeLots.length === 0) return null;
                return (
                  <div className="rounded-xl border border-indigo-200/80 overflow-hidden">
                    <div className="bg-indigo-50/70 px-3.5 py-2 border-b border-indigo-200/70 flex items-center justify-between">
                      <span className="text-xs font-bold text-indigo-800 flex items-center gap-1.5">
                        <Layers size={14} />
                        <span>
                          {language === 'ne'
                            ? 'मूल्य अनुसार स्टक लट विवरण (Active Stock Lots by Price)'
                            : 'Active Stock Lots by Purchase Price'}
                        </span>
                      </span>
                      <span className="text-xs font-semibold text-indigo-700 tabular-nums">
                        {language === 'ne' ? 'औसत दर' : 'Avg Rate'}: {formatCurrency(unitPrice)}/{activeHistoryItem.unit}
                      </span>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs [&_th]:border [&_th]:border-stone-200 [&_td]:border [&_td]:border-stone-200">
                        <thead>
                          <tr className="bg-stone-50 text-stone-600 font-semibold">
                            <th className="p-2">{t.dateBS}</th>
                            <th className="p-2 text-right">{language === 'ne' ? 'प्रति एकाइ दर' : 'Unit Rate'}</th>
                            <th className="p-2 text-right">{language === 'ne' ? 'सुरुको मात्रा' : 'Initial Qty'}</th>
                            <th className="p-2 text-right">{language === 'ne' ? 'हाल बाँकी' : 'Remaining'}</th>
                            <th className="p-2 text-right">{language === 'ne' ? 'हालको मूल्य' : 'Current Value'}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {activeLots.map((lot: InventoryLot) => (
                            <tr key={lot.id} className="hover:bg-stone-50">
                              <td className="p-2 text-stone-600 whitespace-nowrap">
                                {lot.dateBS ? formatDate(lot.dateBS) : '—'}
                              </td>
                              <td className="p-2 text-right font-semibold text-stone-800 tabular-nums">
                                {formatCurrency(lot.unitPrice)} / {activeHistoryItem.unit}
                              </td>
                              <td className="p-2 text-right text-stone-500 tabular-nums">
                                {formatNumber(lot.initialQty)} {activeHistoryItem.unit}
                              </td>
                              <td className="p-2 text-right font-bold text-emerald-700 tabular-nums">
                                {formatNumber(lot.remainingQty)} {activeHistoryItem.unit}
                              </td>
                              <td className="p-2 text-right font-semibold text-stone-800 tabular-nums">
                                {formatCurrency(Math.round(lot.remainingQty * lot.unitPrice * 100) / 100)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr className="bg-stone-50 font-bold text-stone-800">
                            <td colSpan={3} className="p-2 text-right">
                              {language === 'ne' ? 'जम्मा सक्रिय स्टक' : 'Total Active Stock'}
                            </td>
                            <td className="p-2 text-right text-emerald-700 tabular-nums">
                              {formatNumber(current)} {activeHistoryItem.unit}
                            </td>
                            <td className="p-2 text-right tabular-nums">{formatCurrency(stockValue)}</td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </div>
                );
              })()}

              {/* Chronological Adjustment History Table */}
              <div>
                <h3 className="text-xs font-bold text-stone-600 uppercase tracking-wider mb-2">
                  {language === 'ne' ? 'थप / घटाउ र क्षति इतिहास' : 'Adjustment & Loss History'}
                </h3>
                <table className="w-full text-left border-collapse min-w-[680px] [&_th]:border [&_th]:border-stone-200 [&_td]:border [&_td]:border-stone-200">
                  <thead>
                    <tr className="bg-stone-50 text-stone-600 text-xs font-semibold">
                      <th className="p-2.5">{t.dateBS}</th>
                      <th className="p-2.5">{t.reasonType || 'Type'}</th>
                      <th className="p-2.5">{t.reasonDetailsLabel || 'Reason'}</th>
                      <th className="p-2.5 text-right">{t.previousStockLabel || 'Previous'}</th>
                      <th className="p-2.5 text-right">{t.changeQtyLabel || 'Change'}</th>
                      <th className="p-2.5 text-right">{language === 'ne' ? 'दर / रकम' : 'Rate / Value'}</th>
                      <th className="p-2.5 text-right">{t.newStockLabel || 'Remaining'}</th>
                      <th className="p-2.5 text-center">{t.actions}</th>
                    </tr>
                  </thead>
                  <tbody className="text-sm">
                    {activeHistoryLogs.map((log) => {
                      const badge = getReasonBadge(log.reasonCategory);
                      const isAdd = log.actionType === 'ADD';
                      const val =
                        Number(log.totalValue) ||
                        Number(log.lossValue) ||
                        (Number(log.unitPrice) || 0) * log.quantity;
                      return (
                        <tr key={log.id} className="hover:bg-stone-50">
                          <td className="p-2.5 text-stone-600 whitespace-nowrap">
                            {formatDate(log.dateBS)}
                          </td>
                          <td className="p-2.5 whitespace-nowrap">
                            <span
                              className={`inline-flex px-2 py-0.5 rounded-md text-xs font-semibold border ${badge.cls}`}
                            >
                              {badge.label}
                            </span>
                          </td>
                          <td className="p-2.5 text-stone-700">{log.reason}</td>
                          <td className="p-2.5 text-right text-stone-500 tabular-nums whitespace-nowrap">
                            {formatNumber(log.previousStock)} {log.unit}
                          </td>
                          <td
                            className={`p-2.5 text-right font-bold tabular-nums whitespace-nowrap ${
                              isAdd ? 'text-emerald-700' : 'text-rose-600'
                            }`}
                          >
                            {isAdd ? '+' : '-'}
                            {formatNumber(log.quantity)} {log.unit}
                          </td>
                          <td className="p-2.5 text-right tabular-nums whitespace-nowrap">
                            {Number(log.unitPrice) > 0 || val > 0 ? (
                              <div>
                                <div className="font-semibold text-stone-800">{formatCurrency(val)}</div>
                                {Number(log.unitPrice) > 0 && (
                                  <div className="text-[11px] text-stone-500">
                                    @ {formatCurrency(Number(log.unitPrice))}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span className="text-stone-400">—</span>
                            )}
                          </td>
                          <td className="p-2.5 text-right font-semibold text-stone-800 tabular-nums whitespace-nowrap">
                            {formatNumber(log.newStock)} {log.unit}
                          </td>
                          <td className="p-2.5 text-center whitespace-nowrap">
                            {log.reasonCategory !== 'INITIAL' ? (
                              <button
                                onClick={() => {
                                  setRevertError(null);
                                  setConfirmRevertLog(log);
                                }}
                                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold text-stone-600 hover:text-rose-700 hover:bg-rose-50 border border-stone-200 rounded-lg"
                              >
                                <RotateCcw size={12} />
                                <span>{language === 'ne' ? 'फिर्ता' : 'Undo'}</span>
                              </button>
                            ) : (
                              <span className="text-xs text-stone-400">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                    {activeHistoryLogs.length === 0 && (
                      <tr>
                        <td colSpan={8} className="p-8 text-center text-stone-500">
                          {language === 'ne'
                            ? 'यो सामग्रीको कुनै थप/घटाउ इतिहास छैन।'
                            : 'No stock adjustment history recorded for this item yet.'}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 4: Revert Log Entry Confirmation */}
      {confirmRevertLog && (
        <div className="fixed inset-0 bg-stone-900/60 flex items-center justify-center p-4 z-[60]">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center gap-3 text-amber-700">
              <div className="p-2.5 rounded-xl bg-amber-100">
                <RotateCcw size={20} />
              </div>
              <h3 className="text-lg font-bold text-stone-800">
                {t.revertAdjustment || 'Undo Stock Adjustment'}
              </h3>
            </div>
            <p className="text-sm text-stone-600 leading-relaxed">
              {language === 'ne'
                ? `के तपाईं "${confirmRevertLog.itemName}" को (${confirmRevertLog.actionType === 'ADD' ? '+' : '-'}${formatNumber(confirmRevertLog.quantity)} ${confirmRevertLog.unit}) इन्ट्री फिर्ता गर्न चाहनुहुन्छ? स्टक संख्या र दर स्वतः पहिलेकै अवस्थामा फर्कनेछ।`
                : `Revert this (${confirmRevertLog.actionType === 'ADD' ? '+' : '-'}${formatNumber(confirmRevertLog.quantity)} ${confirmRevertLog.unit}) entry for "${confirmRevertLog.itemName}"? Current stock and lot prices will be adjusted automatically.`}
            </p>
            {revertError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
                {revertError}
              </div>
            )}
            <div className="flex justify-end gap-3 pt-2">
              <button
                onClick={() => setConfirmRevertLog(null)}
                disabled={Boolean(revertingLogId)}
                className="px-4 py-2 rounded-xl text-sm font-medium text-stone-600 hover:bg-stone-100"
              >
                {t.cancel}
              </button>
              <button
                onClick={handleConfirmRevertLog}
                disabled={Boolean(revertingLogId)}
                className="px-4 py-2 rounded-xl text-sm font-semibold bg-amber-600 hover:bg-amber-700 text-white disabled:opacity-60"
              >
                {revertingLogId
                  ? language === 'ne'
                    ? 'फिर्ता हुँदैछ...'
                    : 'Reverting...'
                  : language === 'ne'
                  ? 'हो, फिर्ता गर्नुहोस्'
                  : 'Yes, Undo Entry'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 5: Delete Inventory Item Confirmation */}
      {deleteTargetItem && (
        <div className="fixed inset-0 bg-stone-900/60 flex items-center justify-center p-4 z-[60]">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center gap-3 text-rose-700">
              <div className="p-2.5 rounded-xl bg-rose-100">
                <Trash2 size={20} />
              </div>
              <h3 className="text-lg font-bold text-stone-800">{t.delete}</h3>
            </div>
            <p className="text-sm text-stone-600 leading-relaxed">
              {language === 'ne'
                ? `के तपाईं पक्का "${deleteTargetItem.itemName}" र यसको सम्पूर्ण स्टक इतिहास मेटाउन चाहनुहुन्छ?`
                : `Are you sure you want to delete "${deleteTargetItem.itemName}" and all of its stock history?`}
            </p>
            <div className="flex justify-end gap-3 pt-2">
              <button
                onClick={() => setDeleteTargetItem(null)}
                disabled={isDeletingItem}
                className="px-4 py-2 rounded-xl text-sm font-medium text-stone-600 hover:bg-stone-100"
              >
                {t.cancel}
              </button>
              <button
                onClick={handleConfirmDeleteItem}
                disabled={isDeletingItem}
                className="px-4 py-2 rounded-xl text-sm font-semibold bg-rose-600 hover:bg-rose-700 text-white disabled:opacity-60"
              >
                {isDeletingItem
                  ? language === 'ne'
                    ? 'मेटाउँदैछ...'
                    : 'Deleting...'
                  : t.delete}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
