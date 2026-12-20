import React, { useState, useEffect, useRef } from 'react';
import { useOnClickOutside } from './useOnClickOutside';

export type LedgerColKey =
  | 'sn'
  | 'date'
  | 'category'
  | 'party'
  | 'account'
  | 'debit'
  | 'credit'
  | 'amount'
  | 'notes';

export type SummaryColKey =
  | 'sn'
  | 'category'
  | 'parentCategory'
  | 'count'
  | 'expense'
  | 'income'
  | 'share';

export const TABLE_PREFS_STORAGE_KEY = 'agri_finance_table_prefs_v1';

export const DEFAULT_LEDGER_VISIBLE: Record<LedgerColKey, boolean> = {
  sn: true,
  date: true,
  category: true,
  party: true,
  account: true,
  debit: true,
  credit: true,
  amount: true,
  notes: true,
};

export const DEFAULT_SUMMARY_VISIBLE: Record<SummaryColKey, boolean> = {
  sn: true,
  category: true,
  parentCategory: true,
  count: true,
  expense: true,
  income: true,
  share: true,
};

export const DEFAULT_COL_WIDTHS: Record<string, number> = {
  ledger_sn: 48,
  ledger_date: 108,
  ledger_category: 145,
  ledger_party: 170,
  ledger_account: 112,
  ledger_debit: 108,
  ledger_credit: 122,
  ledger_amount: 118,
  ledger_notes: 270,
  ledger_actions: 96,
  summary_sn: 48,
  summary_category: 195,
  summary_parentCategory: 150,
  summary_count: 85,
  summary_expense: 135,
  summary_income: 135,
  summary_share: 85,
  summary_details: 96,
};

export const DEFAULT_ROW_HEIGHT = 34;

export function useFinanceTablePrefs() {
  const [visibleLedgerCols, setVisibleLedgerCols] = useState<Record<LedgerColKey, boolean>>(() => {
    try {
      const raw = localStorage.getItem(TABLE_PREFS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.visibleLedgerCols) return { ...DEFAULT_LEDGER_VISIBLE, ...parsed.visibleLedgerCols };
      }
    } catch {
      // ignore storage errors
    }
    return DEFAULT_LEDGER_VISIBLE;
  });

  const [visibleSummaryCols, setVisibleSummaryCols] = useState<Record<SummaryColKey, boolean>>(() => {
    try {
      const raw = localStorage.getItem(TABLE_PREFS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.visibleSummaryCols) return { ...DEFAULT_SUMMARY_VISIBLE, ...parsed.visibleSummaryCols };
      }
    } catch {
      // ignore storage errors
    }
    return DEFAULT_SUMMARY_VISIBLE;
  });

  const [colWidths, setColWidths] = useState<Record<string, number>>(() => {
    try {
      const raw = localStorage.getItem(TABLE_PREFS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.colWidths) return { ...DEFAULT_COL_WIDTHS, ...parsed.colWidths };
      }
    } catch {
      // ignore storage errors
    }
    return DEFAULT_COL_WIDTHS;
  });

  const [rowHeightPx, setRowHeightPx] = useState<number>(() => {
    try {
      const raw = localStorage.getItem(TABLE_PREFS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (typeof parsed?.rowHeightPx === 'number') {
          return Math.max(24, Math.min(110, parsed.rowHeightPx));
        }
      }
    } catch {
      // ignore storage errors
    }
    return DEFAULT_ROW_HEIGHT;
  });

  const [isCustomizeOpen, setIsCustomizeOpen] = useState(false);
  const customizeRef = useRef<HTMLDivElement>(null);
  useOnClickOutside(customizeRef, () => setIsCustomizeOpen(false));

  useEffect(() => {
    try {
      localStorage.setItem(
        TABLE_PREFS_STORAGE_KEY,
        JSON.stringify({ visibleLedgerCols, visibleSummaryCols, colWidths, rowHeightPx })
      );
    } catch {
      // ignore storage errors
    }
  }, [visibleLedgerCols, visibleSummaryCols, colWidths, rowHeightPx]);

  const startColResize = (e: React.MouseEvent, colKey: string) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startWidth = colWidths[colKey] ?? DEFAULT_COL_WIDTHS[colKey] ?? 120;

    const onMouseMove = (moveEvent: MouseEvent) => {
      const delta = moveEvent.clientX - startX;
      const nextWidth = Math.max(42, Math.min(720, Math.round(startWidth + delta)));
      setColWidths((prev) => ({ ...prev, [colKey]: nextWidth }));
    };

    const onMouseUp = () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };

    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  const startRowResize = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const startY = e.clientY;
    const startHeight = rowHeightPx;

    const onMouseMove = (moveEvent: MouseEvent) => {
      const delta = moveEvent.clientY - startY;
      const nextHeight = Math.max(24, Math.min(110, Math.round(startHeight + delta)));
      setRowHeightPx(nextHeight);
    };

    const onMouseUp = () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };

    document.body.style.cursor = 'row-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  const resetTableCustomization = () => {
    setVisibleLedgerCols(DEFAULT_LEDGER_VISIBLE);
    setVisibleSummaryCols(DEFAULT_SUMMARY_VISIBLE);
    setColWidths(DEFAULT_COL_WIDTHS);
    setRowHeightPx(DEFAULT_ROW_HEIGHT);
  };

  return {
    visibleLedgerCols,
    setVisibleLedgerCols,
    visibleSummaryCols,
    setVisibleSummaryCols,
    colWidths,
    setColWidths,
    rowHeightPx,
    setRowHeightPx,
    isCustomizeOpen,
    setIsCustomizeOpen,
    customizeRef,
    startColResize,
    startRowResize,
    resetTableCustomization,
  };
}
