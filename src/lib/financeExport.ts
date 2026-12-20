import { toPng } from 'html-to-image';
import { Transaction } from '../types';

export type LedgerTransaction = Transaction & { isPartnerOpening?: boolean };

export type SortOption = 'DATE_DESC' | 'DATE_ASC' | 'AMOUNT_DESC' | 'AMOUNT_ASC' | 'CATEGORY_ASC';
export type ReportViewMode = 'LEDGER' | 'SUMMARY';
export type SummarySortOption = 'EXPENSE_DESC' | 'INCOME_DESC' | 'COUNT_DESC' | 'NAME_ASC';

export interface CategorySummaryRow {
  key: string;
  label: string;
  parentCategory: string;
  count: number;
  expenseTotal: number;
  incomeTotal: number;
  expenseSharePct: number;
}

export const csvEscape = (value: unknown) => `"${String(value ?? '').replace(/"/g, '""')}"`;

export async function loadSafeLogoDataUrl(url?: string): Promise<string> {
  if (!url) return '';
  if (url.startsWith('data:')) return url;
  try {
    const resp = await fetch(url, { mode: 'cors' });
    if (!resp.ok) return '';
    const blob = await resp.blob();
    return await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : '');
      reader.onerror = () => resolve('');
      reader.readAsDataURL(blob);
    });
  } catch {
    return '';
  }
}

export async function renderNodeToPng(
  node: HTMLElement,
  excludeFilter?: (n: HTMLElement) => boolean
): Promise<string> {
  const baseOpts = {
    pixelRatio: 2,
    backgroundColor: '#ffffff',
    cacheBust: true,
    filter: excludeFilter,
  };
  try {
    return await toPng(node, baseOpts);
  } catch {
    return await toPng(node, { ...baseOpts, skipFonts: true });
  }
}
