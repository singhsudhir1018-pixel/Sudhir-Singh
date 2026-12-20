import { InventoryItem, InventoryLog, InventoryLogReason } from '../../types';
import { normalizeItemLots, summarizeLots } from '../../lib/inventoryLotHelper';

export type ActiveTab = 'SUMMARY' | 'LOTS' | 'LOGS';
export type AdjustMode = 'ADD' | 'DEDUCT';

export interface InventoryItemTotals {
  current: number;
  damagedLost: number;
  used: number;
  totalHad: number;
  unitPrice: number;
  stockValue: number;
  lossValue: number;
  activeLots: ReturnType<typeof summarizeLots>['activeLots'];
  hasMultipleRates: boolean;
  minRate: number;
  maxRate: number;
}

export function getItemTotals(item: InventoryItem, logs: InventoryLog[]): InventoryItemTotals {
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
}

export function getReasonBadge(reasonCat: InventoryLogReason, t: any) {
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
}

export function getQuickReasonChips(
  adjustMode: AdjustMode,
  reasonCategory: InventoryLogReason,
  language: 'en' | 'ne'
): string[] {
  if (adjustMode === 'ADD') {
    return language === 'ne'
      ? ['नयाँ खरिद गरिएको', 'फिर्ता आएको सामान', 'स्टक मिलान (थप)']
      : ['New purchase', 'Returned stock', 'Stock count correction'];
  }
  switch (reasonCategory) {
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
}
