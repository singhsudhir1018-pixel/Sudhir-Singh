import { Batch, LivestockSpecies, Transaction } from '../../types';

export type QuickEventType = 'MORTALITY' | 'ADDITION' | 'SALE';

export interface SpeciesMeta {
  id: LivestockSpecies;
  labelEn: string;
  labelNe: string;
  defaultBatchEn: string;
  defaultBatchNe: string;
  colorClass: string;
}

export function getSpeciesList(t: any): SpeciesMeta[] {
  return [
    {
      id: 'CHICKEN',
      labelEn: t.speciesChicken || 'Chicks / Poultry',
      labelNe: 'चल्ला / कुखुरा',
      defaultBatchEn: 'Poultry Batch',
      defaultBatchNe: 'कुखुरा / चल्ला ब्याच',
      colorClass: 'bg-amber-50 text-amber-700 border-amber-200',
    },
    {
      id: 'DUCK',
      labelEn: t.speciesDuck || 'Ducks',
      labelNe: 'हाँस',
      defaultBatchEn: 'Duck Batch',
      defaultBatchNe: 'हाँस ब्याच',
      colorClass: 'bg-sky-50 text-sky-700 border-sky-200',
    },
    {
      id: 'GOAT',
      labelEn: t.speciesGoat || 'Goats',
      labelNe: 'बाख्रा',
      defaultBatchEn: 'Goat Batch',
      defaultBatchNe: 'बाख्रा ब्याच',
      colorClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    },
    {
      id: 'FISH',
      labelEn: t.speciesFish || 'Fish / Fingerlings',
      labelNe: 'माछा / भुरा',
      defaultBatchEn: 'Fish Pond Batch',
      defaultBatchNe: 'माछा पोखरी ब्याच',
      colorClass: 'bg-cyan-50 text-cyan-700 border-cyan-200',
    },
    {
      id: 'PIG',
      labelEn: t.speciesPig || 'Pigs',
      labelNe: 'सुँगुर',
      defaultBatchEn: 'Pig Batch',
      defaultBatchNe: 'सुँगुर ब्याच',
      colorClass: 'bg-rose-50 text-rose-700 border-rose-200',
    },
    {
      id: 'CATTLE',
      labelEn: t.speciesCattle || 'Cattle / Buffalo',
      labelNe: 'गाई / भैंसी',
      defaultBatchEn: 'Cattle Batch',
      defaultBatchNe: 'गाई / भैंसी ब्याच',
      colorClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    },
    {
      id: 'OTHER',
      labelEn: t.speciesOther || 'Other',
      labelNe: 'अन्य',
      defaultBatchEn: 'Livestock Batch',
      defaultBatchNe: 'पशुपन्छी ब्याच',
      colorClass: 'bg-stone-100 text-stone-700 border-stone-200',
    },
  ];
}

export function getSpeciesMeta(
  speciesList: SpeciesMeta[],
  species?: LivestockSpecies
): SpeciesMeta {
  return speciesList.find((s) => s.id === species) || speciesList[speciesList.length - 1];
}

export function getAliveCount(b: Batch): number {
  const initial = Number(b.initialCount) || 0;
  const added = Number(b.addedCount) || 0;
  const dead = Number(b.deadCount) || 0;
  const sold = Number(b.soldCount) || 0;
  return Math.max(0, initial + added - dead - sold);
}

export function getMortalityPercent(b: Batch): string {
  const totalIn = (Number(b.initialCount) || 0) + (Number(b.addedCount) || 0);
  if (totalIn <= 0) return '0.0';
  return (((Number(b.deadCount) || 0) / totalIn) * 100).toFixed(1);
}

export function getBatchFinancials(b: Batch, transactions: Transaction[]) {
  const linkedTxs = transactions.filter((tx) => tx.batchId === b.id);
  const txExpense = linkedTxs
    .filter((tx) => tx.type === 'EXPENSE')
    .reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0);
  const txIncome = linkedTxs
    .filter((tx) => tx.type === 'INCOME')
    .reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0);

  const hasPurchaseTx = linkedTxs.some(
    (tx) =>
      tx.type === 'EXPENSE' &&
      (tx.notes?.includes('[Batch Purchase]') || tx.category === 'Livestock Purchase')
  );

  const totalExpense = hasPurchaseTx
    ? txExpense
    : (Number(b.purchaseTotalCost) || Number(b.totalExpense) || 0) + txExpense;

  const totalIncome = txIncome > 0 ? txIncome : Number(b.totalIncome) || 0;

  return {
    totalExpense,
    totalIncome,
    netProfit: totalIncome - totalExpense,
    linkedTxs,
  };
}
