import { InventoryItem, InventoryLot, InventoryLotDeduction } from '../types';

export function normalizeItemLots(item: Partial<InventoryItem>, fallbackDateBS = ''): InventoryLot[] {
  if (Array.isArray(item.lots) && item.lots.length > 0) {
    return item.lots.map((l) => ({
      ...l,
      unitPrice: Number(l.unitPrice) || 0,
      initialQty: Number(l.initialQty) || 0,
      remainingQty: Math.max(0, Number(l.remainingQty) || 0),
    }));
  }
  const cur = Math.max(0, Number(item.currentStock) || 0);
  if (cur <= 0) return [];
  return [
    {
      id: `lot-open-${item.createdAt || Date.now()}`,
      unitPrice: Number(item.unitPrice) || 0,
      initialQty: cur,
      remainingQty: cur,
      dateBS: fallbackDateBS,
      notes: 'Opening Stock',
      createdAt: item.createdAt || Date.now(),
    },
  ];
}

export function summarizeLots(lots: InventoryLot[], fallbackCurrentStock = 0, fallbackUnitPrice = 0) {
  const activeLots = lots.filter((l) => l.remainingQty > 0);
  if (lots.length === 0) {
    const qty = Math.max(0, Number(fallbackCurrentStock) || 0);
    const rate = Math.max(0, Number(fallbackUnitPrice) || 0);
    return {
      activeLots: [] as InventoryLot[],
      totalQty: qty,
      totalValue: Math.round(qty * rate * 100) / 100,
      weightedAvgPrice: rate,
      minRate: rate,
      maxRate: rate,
      hasMultipleRates: false,
      distinctRateCount: rate > 0 ? 1 : 0,
    };
  }

  let totalQty = 0;
  let totalValue = 0;
  const rateSet = new Set<number>();
  let minRate = Infinity;
  let maxRate = -Infinity;

  activeLots.forEach((l) => {
    const q = Math.max(0, Number(l.remainingQty) || 0);
    const r = Math.max(0, Number(l.unitPrice) || 0);
    totalQty += q;
    totalValue += q * r;
    rateSet.add(Math.round(r * 100) / 100);
    if (r < minRate) minRate = r;
    if (r > maxRate) maxRate = r;
  });

  const roundedValue = Math.round(totalValue * 100) / 100;
  const weightedAvgPrice =
    totalQty > 0
      ? Math.round((roundedValue / totalQty) * 100) / 100
      : Math.max(0, Number(fallbackUnitPrice) || 0);

  return {
    activeLots,
    totalQty,
    totalValue: roundedValue,
    weightedAvgPrice,
    minRate: minRate === Infinity ? 0 : minRate,
    maxRate: maxRate === -Infinity ? 0 : maxRate,
    hasMultipleRates: rateSet.size > 1,
    distinctRateCount: rateSet.size,
  };
}

export function addLotToInventory(
  existingLots: InventoryLot[],
  qty: number,
  unitPrice: number,
  dateBS: string,
  notes = ''
): { updatedLots: InventoryLot[]; newLotId: string; totalQty: number; totalValue: number; weightedAvgPrice: number } {
  const cleanQty = Math.max(0, Number(qty) || 0);
  const cleanPrice = Math.max(0, Number(unitPrice) || 0);
  const newLotId = `lot-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  const newLot: InventoryLot = {
    id: newLotId,
    unitPrice: cleanPrice,
    initialQty: cleanQty,
    remainingQty: cleanQty,
    dateBS,
    notes,
    createdAt: Date.now(),
  };

  const updatedLots = [...existingLots, newLot];
  const summary = summarizeLots(updatedLots, cleanQty, cleanPrice);

  return {
    updatedLots,
    newLotId,
    totalQty: summary.totalQty,
    totalValue: summary.totalValue,
    weightedAvgPrice: summary.weightedAvgPrice,
  };
}

export function deductFromInventoryLots(
  existingLots: InventoryLot[],
  qtyToDeduct: number,
  selectedLotId: string // 'FIFO' or specific lot.id
): {
  updatedLots: InventoryLot[];
  deductions: InventoryLotDeduction[];
  totalDeductedValue: number;
  effectiveUnitPrice: number;
  totalQty: number;
  totalValue: number;
  weightedAvgPrice: number;
} {
  let remainingToDeduct = Math.max(0, Number(qtyToDeduct) || 0);
  const deductions: InventoryLotDeduction[] = [];

  const cloned = existingLots.map((l) => ({ ...l }));

  if (selectedLotId && selectedLotId !== 'FIFO') {
    const target = cloned.find((l) => l.id === selectedLotId);
    if (!target || target.remainingQty < remainingToDeduct - 1e-6) {
      throw new Error('Selected price lot does not have enough remaining stock.');
    }
    const take = Math.min(target.remainingQty, remainingToDeduct);
    target.remainingQty = Math.round((target.remainingQty - take) * 10000) / 10000;
    deductions.push({
      lotId: target.id,
      qty: take,
      unitPrice: target.unitPrice,
    });
    remainingToDeduct = 0;
  } else {
    // FIFO order (oldest createdAt first)
    const ordered = [...cloned].sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
    for (const lot of ordered) {
      if (remainingToDeduct <= 1e-6) break;
      if (lot.remainingQty <= 0) continue;
      const take = Math.min(lot.remainingQty, remainingToDeduct);
      lot.remainingQty = Math.round((lot.remainingQty - take) * 10000) / 10000;
      deductions.push({
        lotId: lot.id,
        qty: take,
        unitPrice: lot.unitPrice,
      });
      remainingToDeduct = Math.round((remainingToDeduct - take) * 10000) / 10000;
    }
  }

  const totalDeductedValue =
    Math.round(deductions.reduce((s, d) => s + d.qty * d.unitPrice, 0) * 100) / 100;
  const effectiveUnitPrice =
    qtyToDeduct > 0 ? Math.round((totalDeductedValue / qtyToDeduct) * 100) / 100 : 0;

  const summary = summarizeLots(cloned);
  return {
    updatedLots: cloned,
    deductions,
    totalDeductedValue,
    effectiveUnitPrice,
    totalQty: summary.totalQty,
    totalValue: summary.totalValue,
    weightedAvgPrice: summary.weightedAvgPrice,
  };
}
