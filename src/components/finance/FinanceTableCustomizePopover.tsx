import React from 'react';
import { SlidersHorizontal, X, RotateCcw } from 'lucide-react';
import {
  LedgerColKey,
  SummaryColKey,
} from '../../hooks/useFinanceTablePrefs';
import { ReportViewMode } from '../../lib/financeExport';

interface FinanceTableCustomizePopoverProps {
  language: 'en' | 'ne';
  viewMode: ReportViewMode;
  customizeRef: React.RefObject<HTMLDivElement | null>;
  isCustomizeOpen: boolean;
  setIsCustomizeOpen: React.Dispatch<React.SetStateAction<boolean>>;
  hiddenColsCount: number;
  summaryColumnOptions: { key: SummaryColKey; label: string }[];
  ledgerColumnOptions: { key: LedgerColKey; label: string }[];
  visibleSummaryCols: Record<SummaryColKey, boolean>;
  visibleLedgerCols: Record<LedgerColKey, boolean>;
  toggleSummaryCol: (key: SummaryColKey) => void;
  toggleLedgerCol: (key: LedgerColKey) => void;
  rowHeightPx: number;
  setRowHeightPx: React.Dispatch<React.SetStateAction<number>>;
  resetTableCustomization: () => void;
}

export default function FinanceTableCustomizePopover({
  language,
  viewMode,
  customizeRef,
  isCustomizeOpen,
  setIsCustomizeOpen,
  hiddenColsCount,
  summaryColumnOptions,
  ledgerColumnOptions,
  visibleSummaryCols,
  visibleLedgerCols,
  toggleSummaryCol,
  toggleLedgerCol,
  rowHeightPx,
  setRowHeightPx,
  resetTableCustomization,
}: FinanceTableCustomizePopoverProps) {
  return (
    <div className="relative" ref={customizeRef}>
      <button
        type="button"
        onClick={() => setIsCustomizeOpen((prev) => !prev)}
        className={`flex items-center space-x-2 px-3.5 py-2 rounded-xl border text-sm font-medium transition-colors ${
          isCustomizeOpen || hiddenColsCount > 0
            ? 'bg-amber-50 border-amber-300 text-amber-900'
            : 'bg-white border-stone-200 text-stone-700 hover:bg-stone-50'
        }`}
      >
        <SlidersHorizontal size={16} />
        <span>{language === 'ne' ? 'टेबल / कोलम मिलाउनुहोस्' : 'Customize Table'}</span>
        {hiddenColsCount > 0 && (
          <span className="px-1.5 py-0.5 text-[11px] font-bold rounded-full bg-amber-600 text-white leading-none">
            -{hiddenColsCount}
          </span>
        )}
      </button>

      {isCustomizeOpen && (
        <div className="absolute right-0 sm:left-0 sm:right-auto mt-2 w-80 bg-white border border-stone-200 rounded-2xl shadow-2xl z-50 p-4 space-y-4">
          <div className="flex items-center justify-between border-b border-stone-100 pb-2.5">
            <div>
              <h3 className="text-sm font-bold text-stone-800">
                {language === 'ne' ? 'कोलम र Row साइज मिलाउनुहोस्' : 'Customize Columns & Rows'}
              </h3>
              <p className="text-[11px] text-stone-500">
                {language === 'ne'
                  ? 'प्रिन्ट, PDF र स्क्रिन सबैमा लागू हुन्छ'
                  : 'Applies to Screen, Print & PDF'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsCustomizeOpen(false)}
              className="p-1 text-stone-400 hover:text-stone-600 rounded-lg"
            >
              <X size={16} />
            </button>
          </div>

          {/* Column Toggles */}
          <div className="space-y-1.5">
            <div className="text-xs font-bold text-stone-600">
              {language === 'ne' ? 'देखाउने कोलमहरू छान्नुहोस्:' : 'Show / Hide Columns:'}
            </div>
            <div className="grid grid-cols-2 gap-1.5 max-h-52 overflow-y-auto pr-1">
              {(viewMode === 'SUMMARY' ? summaryColumnOptions : ledgerColumnOptions).map((col) => {
                const checked =
                  viewMode === 'SUMMARY'
                    ? visibleSummaryCols[col.key as SummaryColKey]
                    : visibleLedgerCols[col.key as LedgerColKey];
                return (
                  <label
                    key={col.key}
                    className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-xs cursor-pointer transition-colors ${
                      checked
                        ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900 font-semibold'
                        : 'bg-stone-50 border-stone-200 text-stone-500'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        viewMode === 'SUMMARY'
                          ? toggleSummaryCol(col.key as SummaryColKey)
                          : toggleLedgerCol(col.key as LedgerColKey)
                      }
                      className="rounded border-stone-300 text-emerald-600 focus:ring-emerald-500"
                    />
                    <span className="truncate">{col.label}</span>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Row Height Slider */}
          <div className="space-y-1.5 pt-2 border-t border-stone-100">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-stone-600">
                {language === 'ne' ? 'Row उचाइ (Row Height)' : 'Row Height'}
              </span>
              <span className="font-semibold text-emerald-700 tabular-nums">{rowHeightPx}px</span>
            </div>
            <input
              type="range"
              min={24}
              max={90}
              value={rowHeightPx}
              onChange={(e) => setRowHeightPx(Number(e.target.value))}
              className="w-full accent-emerald-600 cursor-pointer"
            />
            <p className="text-[11px] text-stone-500 leading-snug">
              {language === 'ne'
                ? 'सुझाव: माउसले टेबलको कोलम लाइन दायाँ-बायाँ वा Row को तल्लो लाइन तल-माथि तानेर पनि साइज मिलाउन सकिन्छ।'
                : 'Tip: You can also drag any column right border or row bottom border directly with your mouse.'}
            </p>
          </div>

          <div className="pt-2 border-t border-stone-100 flex items-center justify-between">
            <button
              type="button"
              onClick={resetTableCustomization}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-stone-700 bg-stone-100 hover:bg-stone-200 transition-colors"
            >
              <RotateCcw size={13} />
              <span>{language === 'ne' ? 'डिफल्ट रिसेट' : 'Reset Default'}</span>
            </button>
            <button
              type="button"
              onClick={() => setIsCustomizeOpen(false)}
              className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition-colors"
            >
              {language === 'ne' ? 'ठीक छ' : 'Done'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
