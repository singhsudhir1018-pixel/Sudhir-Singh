import React from 'react';
import { Eye, Edit2, Trash2 } from 'lucide-react';
import { Transaction } from '../../types';
import { LedgerTransaction } from '../../lib/financeExport';
import {
  DEFAULT_COL_WIDTHS,
  DEFAULT_ROW_HEIGHT,
  LedgerColKey,
} from '../../hooks/useFinanceTablePrefs';
import { PartyOrPartnerInfo } from '../../lib/transactionDisplay';

interface FinanceLedgerTableProps {
  language: 'en' | 'ne';
  t: any;
  activeTab: 'ALL' | 'INCOME' | 'EXPENSE' | 'CAPITAL_INFLOW';
  filteredTx: LedgerTransaction[];
  visibleLedgerCols: Record<LedgerColKey, boolean>;
  activeLedgerPrintableKeys: LedgerColKey[];
  colWidths: Record<string, number>;
  setColWidths: React.Dispatch<React.SetStateAction<Record<string, number>>>;
  rowHeightPx: number;
  setRowHeightPx: React.Dispatch<React.SetStateAction<number>>;
  ledgerPrintableTotalWidth: number;
  ledgerLeadingColSpan: number;
  filteredDebitTotal: number;
  filteredCreditTotal: number;
  filteredAmountTotal: number;
  startColResize: (e: React.MouseEvent, colKey: string) => void;
  startRowResize: (e: React.MouseEvent) => void;
  formatDate: (dateBS: string) => string;
  formatCurrency: (val: number) => string;
  getDisplayCategory: (tx: Transaction) => string;
  getDisplayNotes: (tx: Transaction) => string;
  getPartyOrPartnerInfo: (tx: Transaction) => PartyOrPartnerInfo | null;
  getAccountName: (id?: string, method?: string) => string;
  onPreview: (tx: LedgerTransaction) => void;
  onEdit: (tx: Transaction) => void;
  onDelete: (tx: LedgerTransaction) => void;
  onNavigateParties: () => void;
}

export default function FinanceLedgerTable({
  language,
  t,
  activeTab,
  filteredTx,
  visibleLedgerCols,
  activeLedgerPrintableKeys,
  colWidths,
  setColWidths,
  rowHeightPx,
  setRowHeightPx,
  ledgerPrintableTotalWidth,
  ledgerLeadingColSpan,
  filteredDebitTotal,
  filteredCreditTotal,
  filteredAmountTotal,
  startColResize,
  startRowResize,
  formatDate,
  formatCurrency,
  getDisplayCategory,
  getDisplayNotes,
  getPartyOrPartnerInfo,
  getAccountName,
  onPreview,
  onEdit,
  onDelete,
  onNavigateParties,
}: FinanceLedgerTableProps) {
  return (
    <div className="overflow-x-auto print:overflow-visible">
      <table
        style={{
          minWidth: `${ledgerPrintableTotalWidth + (colWidths.ledger_actions ?? 96)}px`,
          ['--row-h' as string]: `${rowHeightPx}px`,
        }}
        className="finance-custom-table w-full text-left border-collapse text-xs sm:text-sm print:text-[11px] [&_th]:border [&_th]:border-stone-200 [&_td]:border [&_td]:border-stone-200"
      >
        <colgroup>
          {activeLedgerPrintableKeys.map((k) => {
            const w = colWidths[`ledger_${k}`] ?? DEFAULT_COL_WIDTHS[`ledger_${k}`] ?? 120;
            const pct = (w / Math.max(ledgerPrintableTotalWidth, 1)) * 100;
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
            style={{ width: `${colWidths.ledger_actions ?? 96}px` }}
          />
        </colgroup>
        <thead>
          <tr className="bg-stone-50 border-b border-stone-200 text-stone-600 font-semibold text-xs sm:text-sm print:text-[11px]">
            {visibleLedgerCols.sn && (
              <th className="relative px-2 py-2 print:px-1.5 print:py-1 text-center select-none overflow-hidden">
                <span className="block truncate">{t.sn}</span>
                <div
                  onMouseDown={(e) => startColResize(e, 'ledger_sn')}
                  onDoubleClick={() => setColWidths((p) => ({ ...p, ledger_sn: DEFAULT_COL_WIDTHS.ledger_sn }))}
                  title={language === 'ne' ? 'कोलम चौडाइ तान्नुहोस्' : 'Drag to resize column'}
                  className="print:hidden absolute top-0 right-0 bottom-0 w-2 cursor-col-resize hover:bg-emerald-500/50 active:bg-emerald-600 z-10"
                />
              </th>
            )}
            {visibleLedgerCols.date && (
              <th className="relative px-2.5 py-2 print:px-2 print:py-1 select-none overflow-hidden">
                <span className="block truncate">{t.dateBS}</span>
                <div
                  onMouseDown={(e) => startColResize(e, 'ledger_date')}
                  onDoubleClick={() => setColWidths((p) => ({ ...p, ledger_date: DEFAULT_COL_WIDTHS.ledger_date }))}
                  title={language === 'ne' ? 'कोलम चौडाइ तान्नुहोस्' : 'Drag to resize column'}
                  className="print:hidden absolute top-0 right-0 bottom-0 w-2 cursor-col-resize hover:bg-emerald-500/50 active:bg-emerald-600 z-10"
                />
              </th>
            )}
            {visibleLedgerCols.category && (
              <th className="relative px-2.5 py-2 print:px-2 print:py-1 select-none overflow-hidden">
                <span className="block truncate">
                  {language === 'ne' ? 'सामग्री / उप-वर्ग' : 'Item / Sub-Category'}
                </span>
                <div
                  onMouseDown={(e) => startColResize(e, 'ledger_category')}
                  onDoubleClick={() => setColWidths((p) => ({ ...p, ledger_category: DEFAULT_COL_WIDTHS.ledger_category }))}
                  title={language === 'ne' ? 'कोलम चौडाइ तान्नुहोस्' : 'Drag to resize column'}
                  className="print:hidden absolute top-0 right-0 bottom-0 w-2 cursor-col-resize hover:bg-emerald-500/50 active:bg-emerald-600 z-10"
                />
              </th>
            )}
            {visibleLedgerCols.party && (
              <th className="relative px-2.5 py-2 print:px-2 print:py-1 select-none overflow-hidden">
                <span className="block truncate">{t.partyOrPartner || 'Party / Partner'}</span>
                <div
                  onMouseDown={(e) => startColResize(e, 'ledger_party')}
                  onDoubleClick={() => setColWidths((p) => ({ ...p, ledger_party: DEFAULT_COL_WIDTHS.ledger_party }))}
                  title={language === 'ne' ? 'कोलम चौडाइ तान्नुहोस्' : 'Drag to resize column'}
                  className="print:hidden absolute top-0 right-0 bottom-0 w-2 cursor-col-resize hover:bg-emerald-500/50 active:bg-emerald-600 z-10"
                />
              </th>
            )}
            {visibleLedgerCols.account && (
              <th className="relative px-2.5 py-2 print:px-2 print:py-1 select-none overflow-hidden">
                <span className="block truncate">{language === 'ne' ? 'खाता' : 'Account'}</span>
                <div
                  onMouseDown={(e) => startColResize(e, 'ledger_account')}
                  onDoubleClick={() => setColWidths((p) => ({ ...p, ledger_account: DEFAULT_COL_WIDTHS.ledger_account }))}
                  title={language === 'ne' ? 'कोलम चौडाइ तान्नुहोस्' : 'Drag to resize column'}
                  className="print:hidden absolute top-0 right-0 bottom-0 w-2 cursor-col-resize hover:bg-emerald-500/50 active:bg-emerald-600 z-10"
                />
              </th>
            )}
            {activeTab === 'ALL' ? (
              <>
                {visibleLedgerCols.debit && (
                  <th className="relative px-2.5 py-2 print:px-2 print:py-1 text-right text-rose-700 select-none overflow-hidden">
                    <span className="block truncate">{language === 'ne' ? 'डेबिट (खर्च)' : 'Debit (Dr.)'}</span>
                    <div
                      onMouseDown={(e) => startColResize(e, 'ledger_debit')}
                      onDoubleClick={() => setColWidths((p) => ({ ...p, ledger_debit: DEFAULT_COL_WIDTHS.ledger_debit }))}
                      title={language === 'ne' ? 'कोलम चौडाइ तान्नुहोस्' : 'Drag to resize column'}
                      className="print:hidden absolute top-0 right-0 bottom-0 w-2 cursor-col-resize hover:bg-emerald-500/50 active:bg-emerald-600 z-10"
                    />
                  </th>
                )}
                {visibleLedgerCols.credit && (
                  <th className="relative px-2.5 py-2 print:px-2 print:py-1 text-right text-emerald-700 select-none overflow-hidden">
                    <span className="block truncate">
                      {language === 'ne' ? 'क्रेडिट (आम्दानी/पूँजी)' : 'Credit (Cr.)'}
                    </span>
                    <div
                      onMouseDown={(e) => startColResize(e, 'ledger_credit')}
                      onDoubleClick={() => setColWidths((p) => ({ ...p, ledger_credit: DEFAULT_COL_WIDTHS.ledger_credit }))}
                      title={language === 'ne' ? 'कोलम चौडाइ तान्नुहोस्' : 'Drag to resize column'}
                      className="print:hidden absolute top-0 right-0 bottom-0 w-2 cursor-col-resize hover:bg-emerald-500/50 active:bg-emerald-600 z-10"
                    />
                  </th>
                )}
              </>
            ) : (
              visibleLedgerCols.amount && (
                <th className="relative px-2.5 py-2 print:px-2 print:py-1 text-right select-none overflow-hidden">
                  <span className="block truncate">{t.amount}</span>
                  <div
                    onMouseDown={(e) => startColResize(e, 'ledger_amount')}
                    onDoubleClick={() => setColWidths((p) => ({ ...p, ledger_amount: DEFAULT_COL_WIDTHS.ledger_amount }))}
                    title={language === 'ne' ? 'कोलम चौडाइ तान्नुहोस्' : 'Drag to resize column'}
                    className="print:hidden absolute top-0 right-0 bottom-0 w-2 cursor-col-resize hover:bg-emerald-500/50 active:bg-emerald-600 z-10"
                  />
                </th>
              )
            )}
            {visibleLedgerCols.notes && (
              <th className="relative px-2.5 py-2 print:px-2 print:py-1 select-none overflow-hidden">
                <span className="block truncate">{language === 'ne' ? 'कैफियत' : 'Remarks / Notes'}</span>
                <div
                  onMouseDown={(e) => startColResize(e, 'ledger_notes')}
                  onDoubleClick={() => setColWidths((p) => ({ ...p, ledger_notes: DEFAULT_COL_WIDTHS.ledger_notes }))}
                  title={language === 'ne' ? 'कोलम चौडाइ तान्नुहोस्' : 'Drag to resize column'}
                  className="print:hidden absolute top-0 right-0 bottom-0 w-2 cursor-col-resize hover:bg-emerald-500/50 active:bg-emerald-600 z-10"
                />
              </th>
            )}
            <th className="relative px-2.5 py-2 text-center select-none print:hidden">
              <span className="block truncate">{t.actions || 'Actions'}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {filteredTx.map((tx, idx) => {
            const isDebit = tx.type === 'EXPENSE';
            const isCredit = tx.type === 'INCOME' || tx.type === 'CAPITAL_INFLOW';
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
                    ? 'Row उचाइ घटाउन/बढाउन तल-माथि तान्नुहोस् (डबल-क्लिक: डिफल्ट)'
                    : 'Drag to resize row height (double-click to reset)'
                }
                className="print:hidden absolute left-0 right-0 bottom-0 h-1.5 cursor-row-resize hover:bg-emerald-500/45 transition-colors z-10"
              />
            );
            return (
              <tr
                key={tx.id || idx}
                className="finance-custom-row border-b border-stone-100 hover:bg-stone-50 print:border-stone-200"
              >
                {visibleLedgerCols.sn && (
                  <td className="relative px-2 py-1 print:px-1.5 print:py-1 text-center text-stone-600 tabular-nums">
                    {idx + 1}
                    {rowDragHandle}
                  </td>
                )}
                {visibleLedgerCols.date && (
                  <td className="relative px-2.5 py-1 print:px-2 print:py-1 whitespace-nowrap overflow-hidden text-ellipsis text-stone-600 tabular-nums">
                    {formatDate(tx.dateBS)}
                    {rowDragHandle}
                  </td>
                )}
                {visibleLedgerCols.category && (
                  <td className="relative px-2.5 py-1 print:px-2 print:py-1 break-words whitespace-normal leading-snug text-stone-800 font-medium">
                    {getDisplayCategory(tx)}
                    {rowDragHandle}
                  </td>
                )}
                {visibleLedgerCols.party && (
                  <td className="relative px-2.5 py-1 print:px-2 print:py-1 break-words whitespace-normal leading-snug text-stone-700">
                    {(() => {
                      const info = getPartyOrPartnerInfo(tx);
                      if (!info) return <span className="text-stone-400 font-normal">-</span>;
                      return (
                        <div className="flex flex-wrap items-center gap-1">
                          <span className="font-semibold text-stone-900">{info.name}</span>
                          <span
                            className={`text-[10px] px-1.5 py-0.5 leading-none rounded border font-medium whitespace-nowrap ${info.badgeColor}`}
                          >
                            {info.badgeLabel}
                          </span>
                        </div>
                      );
                    })()}
                    {rowDragHandle}
                  </td>
                )}
                {visibleLedgerCols.account && (
                  <td className="relative px-2.5 py-1 print:px-2 print:py-1 break-words whitespace-normal leading-snug text-stone-600">
                    {getAccountName(tx.accountId, tx.paymentMethod)}
                    {rowDragHandle}
                  </td>
                )}
                {activeTab === 'ALL' ? (
                  <>
                    {visibleLedgerCols.debit && (
                      <td className="relative px-2.5 py-1 print:px-2 print:py-1 text-right font-semibold tabular-nums whitespace-nowrap overflow-hidden text-rose-600">
                        {isDebit ? formatCurrency(tx.amount) : <span className="text-stone-300 font-normal">-</span>}
                        {rowDragHandle}
                      </td>
                    )}
                    {visibleLedgerCols.credit && (
                      <td
                        className={`relative px-2.5 py-1 print:px-2 print:py-1 text-right font-semibold tabular-nums whitespace-nowrap overflow-hidden ${
                          tx.type === 'CAPITAL_INFLOW' ? 'text-indigo-600' : 'text-emerald-600'
                        }`}
                      >
                        {isCredit ? formatCurrency(tx.amount) : <span className="text-stone-300 font-normal">-</span>}
                        {rowDragHandle}
                      </td>
                    )}
                  </>
                ) : (
                  visibleLedgerCols.amount && (
                    <td
                      className={`relative px-2.5 py-1 print:px-2 print:py-1 text-right font-medium tabular-nums whitespace-nowrap overflow-hidden ${
                        tx.type === 'INCOME'
                          ? 'text-emerald-600'
                          : tx.type === 'CAPITAL_INFLOW'
                          ? 'text-indigo-600'
                          : 'text-rose-600'
                      }`}
                    >
                      {formatCurrency(tx.amount)}
                      {rowDragHandle}
                    </td>
                  )
                )}
                {visibleLedgerCols.notes && (
                  <td
                    className="relative px-2.5 py-1 print:px-2 print:py-1 text-stone-700 whitespace-normal break-words leading-snug"
                    title={getDisplayNotes(tx)}
                  >
                    {getDisplayNotes(tx) ? getDisplayNotes(tx) : <span className="text-stone-300">-</span>}
                    {rowDragHandle}
                  </td>
                )}
                <td className="relative px-2 py-1 text-center whitespace-nowrap print:hidden">
                  <div className="inline-flex justify-center items-center space-x-1">
                    <button
                      onClick={() => onPreview(tx)}
                      className="text-stone-400 hover:text-emerald-600 p-1 rounded-lg hover:bg-emerald-50 transition-colors"
                      title="Preview Receipt"
                    >
                      <Eye size={15} />
                    </button>
                    {tx.isPartnerOpening ? (
                      <button
                        onClick={onNavigateParties}
                        className="text-stone-400 hover:text-blue-600 p-1 rounded-lg hover:bg-blue-50 transition-colors"
                        title={language === 'ne' ? 'साझेदार मेनुबाट सम्पादन गर्नुहोस्' : 'Manage in Parties'}
                      >
                        <Edit2 size={15} />
                      </button>
                    ) : (
                      <>
                        <button
                          onClick={() => onEdit(tx)}
                          className="text-stone-400 hover:text-blue-600 p-1 rounded-lg hover:bg-blue-50 transition-colors"
                          title="Edit"
                        >
                          <Edit2 size={15} />
                        </button>
                        <button
                          onClick={() => onDelete(tx)}
                          className="text-stone-400 hover:text-rose-600 p-1 rounded-lg hover:bg-rose-50 transition-colors"
                          title="Delete"
                        >
                          <Trash2 size={15} />
                        </button>
                      </>
                    )}
                  </div>
                  {rowDragHandle}
                </td>
              </tr>
            );
          })}
          {filteredTx.length === 0 && (
            <tr>
              <td colSpan={activeLedgerPrintableKeys.length + 1} className="p-8 text-center text-stone-500">
                {t.noData}
              </td>
            </tr>
          )}
        </tbody>
        {filteredTx.length > 0 && (
          <tfoot>
            <tr className="bg-stone-100 font-bold text-stone-900 border-t-2 border-stone-300 text-xs sm:text-sm print:text-[11px]">
              {ledgerLeadingColSpan > 0 && (
                <td colSpan={ledgerLeadingColSpan} className="px-2.5 py-2 print:px-2 print:py-1 text-right whitespace-nowrap">
                  {language === 'ne' ? 'जम्मा रकम (Total)' : 'Total'}
                </td>
              )}
              {activeTab === 'ALL' ? (
                <>
                  {visibleLedgerCols.debit && (
                    <td className="px-2.5 py-2 print:px-2 print:py-1 text-right text-rose-700 tabular-nums whitespace-nowrap">
                      {formatCurrency(filteredDebitTotal)}
                    </td>
                  )}
                  {visibleLedgerCols.credit && (
                    <td className="px-2.5 py-2 print:px-2 print:py-1 text-right text-emerald-700 tabular-nums whitespace-nowrap">
                      {formatCurrency(filteredCreditTotal)}
                    </td>
                  )}
                </>
              ) : (
                visibleLedgerCols.amount && (
                  <td
                    className={`px-2.5 py-2 print:px-2 print:py-1 text-right tabular-nums whitespace-nowrap ${
                      activeTab === 'INCOME'
                        ? 'text-emerald-700'
                        : activeTab === 'EXPENSE'
                        ? 'text-rose-700'
                        : 'text-indigo-700'
                    }`}
                  >
                    {formatCurrency(filteredAmountTotal)}
                  </td>
                )
              )}
              {visibleLedgerCols.notes && (
                <td className="px-2.5 py-2 print:px-2 print:py-1 text-xs text-stone-500 font-medium">
                  {ledgerLeadingColSpan === 0 ? (language === 'ne' ? 'जम्मा' : 'Total') : ''}
                </td>
              )}
              <td className="px-2.5 py-2 print:hidden"></td>
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}
