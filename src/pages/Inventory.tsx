import React, { useState, useEffect, useMemo } from 'react';
import { useAppStore } from '../store';
import { translations } from '../lib/translations';
import {
  Plus,
  X,
  History,
  AlertTriangle,
  Package,
  Search,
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
import NepaliDate from 'nepali-datetime';
import { useFormatters } from '../hooks/useFormatters';
import {
  normalizeItemLots,
  summarizeLots,
  addLotToInventory,
  deductFromInventoryLots,
} from '../lib/inventoryLotHelper';
import {
  ActiveTab,
  AdjustMode,
  getItemTotals,
  getQuickReasonChips,
} from '../components/inventory/inventoryUtils';
import InventorySummaryTable from '../components/inventory/InventorySummaryTable';
import InventoryPriceLotsTable from '../components/inventory/InventoryPriceLotsTable';
import InventoryLogsTable from '../components/inventory/InventoryLogsTable';
import InventoryItemModal, { InventoryItemFormState } from '../components/inventory/InventoryItemModal';
import InventoryAdjustModal, {
  AdjustFormState,
  AdjustPreviewState,
} from '../components/inventory/InventoryAdjustModal';
import InventoryHistoryModal from '../components/inventory/InventoryHistoryModal';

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
  const initialForm: InventoryItemFormState = {
    itemName: '',
    category: '',
    subCategory: '',
    currentStock: '',
    unit: 'kg',
    minThreshold: '10',
    unitPrice: '',
    expiryDateBS: '',
  };
  const [formData, setFormData] = useState<InventoryItemFormState>(initialForm);
  const [itemError, setItemError] = useState<string | null>(null);
  const [isSavingItem, setIsSavingItem] = useState(false);

  // Quick Stock Adjustment Modal (ADD or DEDUCT with reason & lot pricing)
  const [isAdjustModalOpen, setIsAdjustModalOpen] = useState(false);
  const [adjustTarget, setAdjustTarget] = useState<InventoryItem | null>(null);
  const [adjustMode, setAdjustMode] = useState<AdjustMode>('DEDUCT');
  const [adjustForm, setAdjustForm] = useState<AdjustFormState>({
    reasonCategory: 'DAMAGED',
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

  const computeTotals = (item: InventoryItem) => getItemTotals(item, logs);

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
    const totalItems = inventory.length;
    let totalStockValue = 0;
    let lowStockCount = 0;
    let outOfStockCount = 0;
    let totalLossValue = 0;
    let itemsWithDamageCount = 0;
    let damageEventCount = 0;
    let usedEventCount = 0;

    inventory.forEach((item) => {
      const { current, damagedLost, stockValue, lossValue } = getItemTotals(item, logs);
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
      const { current, damagedLost } = getItemTotals(item, logs);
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

  const quickReasonChips = useMemo(
    () => getQuickReasonChips(adjustMode, adjustForm.reasonCategory, language),
    [adjustMode, adjustForm.reasonCategory, language]
  );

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

            let lotMatched = false;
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
                lotMatched = true;
              }
            }

            if (!lotMatched && lots.length > 0 && qty > 0) {
              const currentLotQty = summarizeLots(lots).totalQty;
              if (currentLotQty > 0) {
                lots = deductFromInventoryLots(lots, Math.min(qty, currentLotQty), 'FIFO').updatedLots;
              }
            }

            const nextStock = Math.max(0, Math.round((curStock - qty) * 10000) / 10000);
            const summary = summarizeLots(lots, nextStock, Number(itemData.unitPrice) || 0);
            transaction.update(itemRef, {
              currentStock: lots.length > 0 ? summary.totalQty : nextStock,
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
  const adjustPreview: AdjustPreviewState | null = useMemo(() => {
    if (!adjustTarget) return null;
    const cur = Math.max(0, Number(adjustTarget.currentStock) || 0);
    const qty = Math.max(0, Number(adjustForm.quantity) || 0);
    const lots = normalizeItemLots(adjustTarget);
    const activeLots = lots.filter((l) => l.remainingQty > 0);

    if (adjustMode === 'ADD') {
      const rate = Math.max(0, Number(adjustForm.unitPrice) || 0);
      const projectedQty = cur + qty;
      const curTotals = getItemTotals(adjustTarget, logs);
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
    return getItemTotals(target, logs).hasMultipleRates;
  }, [editingId, inventory, logs]);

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
        <InventorySummaryTable
          language={language}
          t={t}
          loading={loading}
          filteredInventory={filteredInventory}
          computeTotals={computeTotals}
          formatDate={formatDate}
          formatNumber={formatNumber}
          formatCurrency={formatCurrency}
          openAdjustModal={openAdjustModal}
          onViewHistory={(item) => setHistoryItem(item)}
          onEdit={openEdit}
          onDelete={(item) => setDeleteTargetItem(item)}
        />
      )}

      {/* TAB 2: Price Lots Overview Table */}
      {activeTab === 'LOTS' && (
        <InventoryPriceLotsTable
          language={language}
          t={t}
          allActivePriceLots={allActivePriceLots}
          formatDate={formatDate}
          formatNumber={formatNumber}
          formatCurrency={formatCurrency}
          openAdjustModal={openAdjustModal}
        />
      )}

      {/* TAB 3: Adjustment & Loss History Log Table */}
      {activeTab === 'LOGS' && (
        <InventoryLogsTable
          language={language}
          t={t}
          filteredLogs={filteredLogs}
          formatDate={formatDate}
          formatNumber={formatNumber}
          formatCurrency={formatCurrency}
          onRequestRevert={(log) => {
            setRevertError(null);
            setConfirmRevertLog(log);
          }}
        />
      )}

      {/* MODAL 1: Add / Edit Inventory Item */}
      <InventoryItemModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        editingId={editingId}
        editingItemHasMultipleLots={editingItemHasMultipleLots}
        formData={formData}
        setFormData={setFormData}
        itemError={itemError}
        isSavingItem={isSavingItem}
        onSave={handleSave}
        language={language}
        t={t}
      />

      {/* MODAL 2: Add, Use, or Deduct Stock (with Variable Rates / Price Lots & Reason) */}
      <InventoryAdjustModal
        isOpen={isAdjustModalOpen}
        adjustTarget={adjustTarget}
        adjustPreview={adjustPreview}
        adjustMode={adjustMode}
        setAdjustMode={setAdjustMode}
        adjustForm={adjustForm}
        setAdjustForm={setAdjustForm}
        adjustError={adjustError}
        setAdjustError={setAdjustError}
        isSavingAdjust={isSavingAdjust}
        inventory={inventory}
        quickReasonChips={quickReasonChips}
        onClose={() => {
          setIsAdjustModalOpen(false);
          setAdjustTarget(null);
        }}
        onSelectAdjustItem={handleSelectAdjustItem}
        onAddPricingChange={handleAddPricingChange}
        onSubmit={handleSaveAdjustment}
        language={language}
        t={t}
        formatDate={formatDate}
        formatNumber={formatNumber}
        formatCurrency={formatCurrency}
      />

      {/* MODALS 3, 4 & 5: History/Lots, Revert Log Confirm, Delete Item Confirm */}
      <InventoryHistoryModal
        activeHistoryItem={activeHistoryItem}
        activeHistoryLogs={activeHistoryLogs}
        onCloseHistory={() => setHistoryItem(null)}
        computeTotals={computeTotals}
        openAdjustModal={openAdjustModal}
        confirmRevertLog={confirmRevertLog}
        setConfirmRevertLog={setConfirmRevertLog}
        revertingLogId={revertingLogId}
        revertError={revertError}
        setRevertError={setRevertError}
        onConfirmRevertLog={handleConfirmRevertLog}
        deleteTargetItem={deleteTargetItem}
        setDeleteTargetItem={setDeleteTargetItem}
        isDeletingItem={isDeletingItem}
        onConfirmDeleteItem={handleConfirmDeleteItem}
        language={language}
        t={t}
        formatDate={formatDate}
        formatNumber={formatNumber}
        formatCurrency={formatCurrency}
      />
    </div>
  );
}
