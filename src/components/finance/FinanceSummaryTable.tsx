import React from 'react';
import { Eye } from 'lucide-react';
import { CategorySummaryRow } from '../../lib/financeExport';
import {
  DEFAULT_COL_WIDTHS,
  DEFAULT_ROW_HEIGHT,
  SummaryColKey,
} from '../../hooks/useFinanceTablePrefs';

interface FinanceSummaryTableProps {
  language: 'en' | 'ne';
  t: any;
  categorySummaryRows: CategorySummaryRow[];
  visibleSummaryCols: Record<SummaryColKey, boolean>;
  activeSummaryPrintableKeys: SummaryColKey[];
  colWidths: Record<string, number>;
  setColWidths: React.Dispatch<React.SetStateAction<Record<string, number>>>;
  rowHeightPx: number;
  setRowHeightPx: React.Dispatch<React.SetStateAction<number>>;
  summaryPrintableTotalWidth: number;
  summaryLeadingColSpan: number;
  summaryGrandCount: number;
  summaryGrandExpense: number;
  summaryGrandIncome: number;
  startColResize: (e: React.MouseEvent, colKey: string) => void;
  startRowResize: (e: React.MouseEvent) => void;
  formatCurrency: (val: number) => string;
  formatNumber: (val: number) => string;
  onSelectCategory: (label: string) => void;
}

export default function FinanceSummaryTable({
  language,
  t,
  categorySummaryRows,
  visibleSummaryCols,
  activeSummaryPrintableKeys,
  colWidths,
  setColWidths,
  rowHeightPx,
  setRowHeightPx,
  summaryPrintableTotalWidth,
  summaryLeadingColSpan,
  summaryGrandCount,
  summaryGrandExpense,
  summaryGrandIncome,
  startColResize,
  startRowResize,
  formatCurrency,
  formatNumber,
  onSelectCategory,
}: FinanceSummaryTableProps) {
  return (
    <div className="overflow-x-auto print:overflow-visible">
      <table
        style={{
          minWidth: `${summaryPrintableTotalWidth + (colWidths.summary_details ?? 96)}px`,
          ['--row-h' as string]: `${rowHeightPx}px`,
        }}
        className="finance-custom-table w-full text-left border-collapse text-xs sm:text-sm print:text-[11px] [&_th]:border [&_th]:border-stone-200 [&_td]:border [&_td]:border-stone-200"
      >
        <colgroup>
          {activeSummaryPrintableKeys.map((k) => {
            const w = colWidths[`summary_${k}`] ?? DEFAULT_COL_WIDTHS[`summary_${k}`] ?? 120;
            const pct = (w / Math.max(summaryPrintableTotalWidth, 1)) * 100;
            return (
              <col
                key={k}
                className="finance-custom-col"
                style={
                  {
                    '--col-px': `${w}px`,
                    '--col-pct': `${pct.toFixed(2)}%`,
                  } as React.CSSProperties
                }
              />
            );
          })}
          <col
            className="print:hidden"
            style={{ width: `${colWidths.summary_details ?? 96}px` }}
          />
        </colgroup>
        <thead>
          <tr className="bg-stone-50 border-b border-stone-200 text-stone-600 font-semibold text-xs sm:text-sm print:text-[11px]">
            {visibleSummaryCols.sn && (
              <th className="relative px-2 py-2 print:px-1.5 print:py-1 text-center select-none overflow-hidden">
                <span className="block truncate">{t.sn}</span>
                <div
                  onMouseDown={(e) => startColResize(e, 'summary_sn')}
                  onDoubleClick={() => setColWidths((p) => ({ ...p, summary_sn: DEFAULT_COL_WIDTHS.summary_sn }))}
                  className="print:hidden absolute top-0 right-0 bottom-0 w-2 cursor-col-resize hover:bg-emerald-500/50 active:bg-emerald-600 z-10"
                />
              </th>
            )}
            {visibleSummaryCols.category && (
              <th className="relative px-2.5 py-2 print:px-2 print:py-1 select-none overflow-hidden">
                <span className="block truncate">{language === 'ne' ? 'सामग्री / शीर्षक' : 'Item / Sub-Category'}</span>
                <div
                  onMouseDown={(e) => startColResize(e, 'summary_category')}
                  onDoubleClick={() => setColWidths((p) => ({ ...p, summary_category: DEFAULT_COL_WIDTHS.summary_category }))}
                  className="print:hidden absolute top-0 right-0 bottom-0 w-2 cursor-col-resize hover:bg-emerald-500/50 active:bg-emerald-600 z-10"
                />
              </th>
            )}
            {visibleSummaryCols.parentCategory && (
              <th className="relative px-2.5 py-2 print:px-2 print:py-1 select-none overflow-hidden">
                <span className="block truncate">{language === 'ne' ? 'मुख्य वर्ग' : 'Parent Category'}</span>
                <div
                  onMouseDown={(e) => startColResize(e, 'summary_parentCategory')}
                  onDoubleClick={() => setColWidths((p) => ({ ...p, summary_parentCategory: DEFAULT_COL_WIDTHS.summary_parentCategory }))}
                  className="print:hidden absolute top-0 right-0 bottom-0 w-2 cursor-col-resize hover:bg-emerald-500/50 active:bg-emerald-600 z-10"
                />
              </th>
            )}
            {visibleSummaryCols.count && (
              <th className="relative px-2.5 py-2 print:px-2 print:py-1 text-center select-none overflow-hidden">
                <span className="block truncate">{language === 'ne' ? 'संख्या' : 'Count'}</span>
                <div
                  onMouseDown={(e) => startColResize(e, 'summary_count')}
                  onDoubleClick={() => setColWidths((p) => ({ ...p, summary_count: DEFAULT_COL_WIDTHS.summary_count }))}
                  className="print:hidden absolute top-0 right-0 bottom-0 w-2 cursor-col-resize hover:bg-emerald-500/50 active:bg-emerald-600 z-10"
                />
              </th>
            )}
            {visibleSummaryCols.expense && (
              <th className="relative px-2.5 py-2 print:px-2 print:py-1 text-right text-rose-700 select-none overflow-hidden">
                <span className="block truncate">{language === 'ne' ? 'जम्मा खर्च (डेबिट)' : 'Total Expense (Dr.)'}</span>
                <div
                  onMouseDown={(e) => startColResize(e, 'summary_expense')}
                  onDoubleClick={() => setColWidths((p) => ({ ...p, summary_expense: DEFAULT_COL_WIDTHS.summary_expense }))}
                  className="print:hidden absolute top-0 right-0 bottom-0 w-2 cursor-col-resize hover:bg-emerald-500/50 active:bg-emerald-600 z-10"
                />
              </th>
            )}
            {visibleSummaryCols.income && (
              <th className="relative px-2.5 py-2 print:px-2 print:py-1 text-right text-emerald-700 select-none overflow-hidden">
                <span className="block truncate">{language === 'ne' ? 'जम्मा आम्दानी/पूँजी (क्रेडिट)' : 'Total Credit (Cr.)'}</span>
                <div
                  onMouseDown={(e) => startColResize(e, 'summary_income')}
                  onDoubleClick={() => setColWidths((p) => ({ ...p, summary_income: DEFAULT_COL_WIDTHS.summary_income }))}
                  className="print:hidden absolute top-0 right-0 bottom-0 w-2 cursor-col-resize hover:bg-emerald-500/50 active:bg-emerald-600 z-10"
                />
              </th>
            )}
            {visibleSummaryCols.share && (
              <th className="relative px-2.5 py-2 print:px-2 print:py-1 text-right select-none overflow-hidden">
                <span className="block truncate">{language === 'ne' ? 'खर्च %' : 'Share %'}</span>
                <div
                  onMouseDown={(e) => startColResize(e, 'summary_share')}
                  onDoubleClick={() => setColWidths((p) => ({ ...p, summary_share: DEFAULT_COL_WIDTHS.summary_share }))}
                  className="print:hidden absolute top-0 right-0 bottom-0 w-2 cursor-col-resize hover:bg-emerald-500/50 active:bg-emerald-600 z-10"
                />
              </th>
            )}
            <th className="px-2.5 py-2 text-center select-none print:hidden">
              <span className="block truncate">{language === 'ne' ? 'विवरण' : 'Details'}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {categorySummaryRows.map((row, idx) => {
            const rowDragHandle = (
              <div
                onMouseDown={startRowResize}
                onClick={(e) => e.stopPropagation()}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  setRowHeightPx(DEFAULT_ROW_HEIGHT);
                }}
                title={
                  language === 'ne'
                    ? 'Row उचाइ घटाउन/बढाउन तल-माथि तान्नुहोस्'
                    : 'Drag to resize row height'
                }
                className="print:hidden absolute left-0 right-0 bottom-0 h-1.5 cursor-row-resize hover:bg-emerald-500/45 transition-colors z-10"
              />
            );
            return (
              <tr
                key={row.key}
                onClick={() => onSelectCategory(row.label)}
                className="finance-custom-row border-b border-stone-100 hover:bg-indigo-50/40 cursor-pointer print:border-stone-200 transition-colors"
              >
                {visibleSummaryCols.sn && (
                  <td className="relative px-2 py-1 print:px-1.5 print:py-1 text-center text-stone-600 tabular-nums">
                    {idx + 1}
                    {rowDragHandle}
                  </td>
                )}
                {visibleSummaryCols.category && (
                  <td className="relative px-2.5 py-1 print:px-2 print:py-1 font-semibold text-stone-800 break-words whitespace-normal leading-snug">
                    {row.label}
                    {rowDragHandle}
                  </td>
                )}
                {visibleSummaryCols.parentCategory && (
                  <td className="relative px-2.5 py-1 print:px-2 print:py-1 text-stone-500 break-words whitespace-normal leading-snug">
                    {row.parentCategory || '-'}
                    {rowDragHandle}
                  </td>
                )}
                {visibleSummaryCols.count && (
                  <td className="relative px-2.5 py-1 print:px-2 print:py-1 text-center text-stone-700 tabular-nums whitespace-nowrap">
                    {formatNumber(row.count)}
                    {rowDragHandle}
                  </td>
                )}
                {visibleSummaryCols.expense && (
                  <td className="relative px-2.5 py-1 print:px-2 print:py-1 text-right font-bold text-rose-600 tabular-nums whitespace-nowrap">
                    {row.expenseTotal > 0 ? formatCurrency(row.expenseTotal) : '-'}
                    {rowDragHandle}
                  </td>
                )}
                {visibleSummaryCols.income && (
                  <td className="relative px-2.5 py-1 print:px-2 print:py-1 text-right font-bold text-emerald-600 tabular-nums whitespace-nowrap">
                    {row.incomeTotal > 0 ? formatCurrency(row.incomeTotal) : '-'}
                    {rowDragHandle}
                  </td>
                )}
                {visibleSummaryCols.share && (
                  <td className="relative px-2.5 py-1 print:px-2 print:py-1 text-right text-stone-600 tabular-nums whitespace-nowrap">
                    {row.expenseTotal > 0 ? `${row.expenseSharePct}%` : '-'}
                    {rowDragHandle}
                  </td>
                )}
                <td className="relative px-2.5 py-1 text-center whitespace-nowrap print:hidden">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 text-xs font-semibold">
                    <Eye size={13} />
                    <span>{language === 'ne' ? 'हेर्नुहोस्' : 'View'}</span>
                  </span>
                  {rowDragHandle}
                </td>
              </tr>
            );
          })}
          {categorySummaryRows.length === 0 && (
            <tr>
              <td colSpan={activeSummaryPrintableKeys.length + 1} className="p-8 text-center text-stone-500">
                {t.noData}
              </td>
            </tr>
          )}
        </tbody>
        {categorySummaryRows.length > 0 && (
          <tfoot>
            <tr className="bg-stone-100 font-bold text-stone-900 border-t-2 border-stone-300 text-xs sm:text-sm print:text-[11px]">
              {summaryLeadingColSpan > 0 && (
                <td colSpan={summaryLeadingColSpan} className="px-2.5 py-2 print:px-2 print:py-1 text-right whitespace-nowrap">
                  {language === 'ne' ? 'जम्मा रकम (Total)' : 'Total'}
                </td>
              )}
              {visibleSummaryCols.count && (
                <td className="px-2.5 py-2 print:px-2 print:py-1 text-center tabular-nums whitespace-nowrap">
                  {formatNumber(summaryGrandCount)}
                </td>
              )}
              {visibleSummaryCols.expense && (
                <td className="px-2.5 py-2 print:px-2 print:py-1 text-right text-rose-700 tabular-nums whitespace-nowrap">
                  {formatCurrency(summaryGrandExpense)}
                </td>
              )}
              {visibleSummaryCols.income && (
                <td className="px-2.5 py-2 print:px-2 print:py-1 text-right text-emerald-700 tabular-nums whitespace-nowrap">
                  {formatCurrency(summaryGrandIncome)}
                </td>
              )}
              {visibleSummaryCols.share && (
                <td className="px-2.5 py-2 print:px-2 print:py-1 text-right tabular-nums whitespace-nowrap">100%</td>
              )}
              <td className="px-2.5 py-2 print:hidden"></td>
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}
