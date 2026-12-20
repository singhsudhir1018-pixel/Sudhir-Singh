import React from 'react';
import { Transaction } from '../../types';
import { CategorySummaryRow, LedgerTransaction } from '../../lib/financeExport';
import { DEFAULT_COL_WIDTHS, LedgerColKey, SummaryColKey } from '../../hooks/useFinanceTablePrefs';
import { PartyOrPartnerInfo } from '../../lib/transactionDisplay';

interface FinancePdfPrintSheetsProps {
  pdfContainerRef: React.RefObject<HTMLDivElement | null>;
  pdfPages: LedgerTransaction[][] | null;
  pdfSummaryPages: CategorySummaryRow[][] | null;
  printOrientation: 'auto' | 'landscape' | 'portrait';
  pdfLogoDataUrl: string;
  farmProfile: {
    name?: string;
    address?: string;
    panNumber?: string;
    regNumber?: string;
    phone?: string;
    email?: string;
  };
  language: 'en' | 'ne';
  t: any;
  todayBS: string;
  activeTab: 'ALL' | 'INCOME' | 'EXPENSE' | 'CAPITAL_INFLOW';
  activeTabLabel: string;
  activeFilterDescription: string;
  rowHeightPx: number;
  colWidths: Record<string, number>;
  visibleSummaryCols: Record<SummaryColKey, boolean>;
  activeSummaryPrintableKeys: SummaryColKey[];
  summaryPrintableTotalWidth: number;
  summaryLeadingColSpan: number;
  categorySummaryRows: CategorySummaryRow[];
  summaryGrandCount: number;
  summaryGrandExpense: number;
  summaryGrandIncome: number;
  visibleLedgerCols: Record<LedgerColKey, boolean>;
  activeLedgerPrintableKeys: LedgerColKey[];
  ledgerPrintableTotalWidth: number;
  ledgerLeadingColSpan: number;
  filteredTx: LedgerTransaction[];
  filteredDebitTotal: number;
  filteredCreditTotal: number;
  filteredAmountTotal: number;
  formatDate: (dateBS: string) => string;
  formatCurrency: (val: number) => string;
  formatNumber: (val: number) => string;
  getPartyOrPartnerInfo: (tx: Transaction) => PartyOrPartnerInfo | null;
  getDisplayCategory: (tx: Transaction) => string;
  getDisplayNotes: (tx: Transaction) => string;
  getAccountName: (id?: string, method?: string) => string;
}

export default function FinancePdfPrintSheets({
  pdfContainerRef,
  pdfPages,
  pdfSummaryPages,
  printOrientation,
  pdfLogoDataUrl,
  farmProfile,
  language,
  t,
  todayBS,
  activeTab,
  activeTabLabel,
  activeFilterDescription,
  rowHeightPx,
  colWidths,
  visibleSummaryCols,
  activeSummaryPrintableKeys,
  summaryPrintableTotalWidth,
  summaryLeadingColSpan,
  categorySummaryRows,
  summaryGrandCount,
  summaryGrandExpense,
  summaryGrandIncome,
  visibleLedgerCols,
  activeLedgerPrintableKeys,
  ledgerPrintableTotalWidth,
  ledgerLeadingColSpan,
  filteredTx,
  filteredDebitTotal,
  filteredCreditTotal,
  filteredAmountTotal,
  formatDate,
  formatCurrency,
  formatNumber,
  getPartyOrPartnerInfo,
  getDisplayCategory,
  getDisplayNotes,
  getAccountName,
}: FinancePdfPrintSheetsProps) {
  if (!pdfPages && !pdfSummaryPages) return null;

  const isLandscape = printOrientation === 'landscape';
  const firstPageSize = isLandscape ? 15 : 24;
  const nextPageSize = isLandscape ? 19 : 29;
  const totalPages = pdfSummaryPages ? pdfSummaryPages.length : pdfPages?.length || 1;
  const pagesArr = pdfSummaryPages || pdfPages || [];

  return (
    <div
      ref={pdfContainerRef}
      aria-hidden="true"
      className="fixed left-[-10000px] top-0 pointer-events-none z-[-1] bg-white"
    >
      {pagesArr.map((pageRows, pageIndex) => {
        const isFirst = pageIndex === 0;
        const isLast = pageIndex === totalPages - 1;
        const startIndex = isFirst ? 0 : firstPageSize + (pageIndex - 1) * nextPageSize;

        return (
          <div
            key={pageIndex}
            style={{
              width: isLandscape ? '1122px' : '794px',
              height: isLandscape ? '793px' : '1122px',
              padding: '28px',
            }}
            className="pdf-page-sheet bg-white text-stone-900 flex flex-col justify-between box-border"
          >
            <div>
              {isFirst ? (
                <div className="mb-3 pb-2.5 border-b-2 border-stone-300">
                  <div className="flex items-center justify-center gap-3 text-center">
                    {pdfLogoDataUrl && (
                      <img
                        src={pdfLogoDataUrl}
                        alt="Farm Logo"
                        className="w-12 h-12 object-contain rounded-lg border border-stone-200"
                      />
                    )}
                    <div>
                      {farmProfile.name && (
                        <h1 className="text-xl font-extrabold text-stone-900">{farmProfile.name}</h1>
                      )}
                      {farmProfile.address && (
                        <p className="text-xs font-semibold text-stone-700 mt-0.5">{farmProfile.address}</p>
                      )}
                      {(farmProfile.panNumber || farmProfile.regNumber || farmProfile.phone || farmProfile.email) && (
                        <p className="text-[11px] text-stone-600 mt-0.5 flex flex-wrap items-center justify-center gap-x-3">
                          {farmProfile.panNumber && (
                            <span>
                              {language === 'ne' ? 'प्यान/भ्याट नं.' : 'PAN/VAT'}: <strong>{farmProfile.panNumber}</strong>
                            </span>
                          )}
                          {farmProfile.regNumber && (
                            <span>
                              {language === 'ne' ? 'दर्ता नं.' : 'Reg. No.'}: <strong>{farmProfile.regNumber}</strong>
                            </span>
                          )}
                          {farmProfile.phone && (
                            <span>
                              {language === 'ne' ? 'मोबाइल नं.' : 'Phone'}: <strong>{farmProfile.phone}</strong>
                            </span>
                          )}
                          {farmProfile.email && (
                            <span>
                              {language === 'ne' ? 'इमेल' : 'Email'}: <strong>{farmProfile.email}</strong>
                            </span>
                          )}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="mt-2 pt-1.5 border-t border-stone-200 flex items-center justify-between text-[11px] text-stone-700">
                    <span className="font-bold">
                      {language === 'ne' ? 'वित्तीय प्रतिवेदन' : 'Financial Report'} — {activeTabLabel}
                    </span>
                    <span>{language === 'ne' ? `मिति: ${formatDate(todayBS)}` : `Date: ${formatDate(todayBS)}`}</span>
                  </div>
                  {activeFilterDescription && (
                    <div className="mt-1 text-[10px] text-stone-600 font-medium">{activeFilterDescription}</div>
                  )}
                </div>
              ) : (
                <div className="mb-2 pb-1.5 border-b border-stone-300 flex items-center justify-between text-[11px] text-stone-600">
                  <span className="font-bold text-stone-800">
                    {farmProfile.name || t.finance} — {activeTabLabel}
                  </span>
                  <span>{language === 'ne' ? `मिति: ${formatDate(todayBS)}` : `Date: ${formatDate(todayBS)}`}</span>
                </div>
              )}

              {pdfSummaryPages ? (
                <table
                  style={{ tableLayout: 'fixed' }}
                  className="w-full text-left border-collapse text-[11px] [&_th]:border [&_th]:border-stone-300 [&_td]:border [&_td]:border-stone-300"
                >
                  <colgroup>
                    {activeSummaryPrintableKeys.map((k) => {
                      const w = colWidths[`summary_${k}`] ?? DEFAULT_COL_WIDTHS[`summary_${k}`] ?? 120;
                      const pct = (w / Math.max(summaryPrintableTotalWidth, 1)) * 100;
                      return <col key={k} style={{ width: `${pct.toFixed(2)}%` }} />;
                    })}
                  </colgroup>
                  <thead>
                    <tr className="bg-stone-100 text-stone-700 font-semibold">
                      {visibleSummaryCols.sn && <th className="px-1.5 py-1.5 text-center">{t.sn}</th>}
                      {visibleSummaryCols.category && (
                        <th className="px-2 py-1.5">
                          {language === 'ne' ? 'सामग्री / शीर्षक' : 'Item / Sub-Category'}
                        </th>
                      )}
                      {visibleSummaryCols.parentCategory && (
                        <th className="px-2 py-1.5">
                          {language === 'ne' ? 'मुख्य वर्ग' : 'Parent Category'}
                        </th>
                      )}
                      {visibleSummaryCols.count && (
                        <th className="px-2 py-1.5 text-center">{language === 'ne' ? 'संख्या' : 'Count'}</th>
                      )}
                      {visibleSummaryCols.expense && (
                        <th className="px-2 py-1.5 text-right text-rose-700">
                          {language === 'ne' ? 'जम्मा खर्च (डेबिट)' : 'Total Expense (Dr.)'}
                        </th>
                      )}
                      {visibleSummaryCols.income && (
                        <th className="px-2 py-1.5 text-right text-emerald-700">
                          {language === 'ne' ? 'जम्मा क्रेडिट' : 'Total Credit (Cr.)'}
                        </th>
                      )}
                      {visibleSummaryCols.share && (
                        <th className="px-2 py-1.5 text-right">{language === 'ne' ? 'खर्च %' : 'Share %'}</th>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {(pageRows as CategorySummaryRow[]).map((row, rowIdx) => {
                      const globalIdx = startIndex + rowIdx;
                      return (
                        <tr key={row.key} style={{ height: `${rowHeightPx}px` }} className="bg-white">
                          {visibleSummaryCols.sn && (
                            <td className="px-1.5 py-1 text-center text-stone-600 tabular-nums">{globalIdx + 1}</td>
                          )}
                          {visibleSummaryCols.category && (
                            <td className="px-2 py-1 font-semibold text-stone-800 break-words leading-snug">{row.label}</td>
                          )}
                          {visibleSummaryCols.parentCategory && (
                            <td className="px-2 py-1 text-stone-600 break-words leading-snug">{row.parentCategory || '-'}</td>
                          )}
                          {visibleSummaryCols.count && (
                            <td className="px-2 py-1 text-center text-stone-700 tabular-nums">{formatNumber(row.count)}</td>
                          )}
                          {visibleSummaryCols.expense && (
                            <td className="px-2 py-1 text-right font-semibold text-rose-600 tabular-nums whitespace-nowrap">
                              {row.expenseTotal > 0 ? formatCurrency(row.expenseTotal) : '-'}
                            </td>
                          )}
                          {visibleSummaryCols.income && (
                            <td className="px-2 py-1 text-right font-semibold text-emerald-600 tabular-nums whitespace-nowrap">
                              {row.incomeTotal > 0 ? formatCurrency(row.incomeTotal) : '-'}
                            </td>
                          )}
                          {visibleSummaryCols.share && (
                            <td className="px-2 py-1 text-right text-stone-600 tabular-nums whitespace-nowrap">
                              {row.expenseTotal > 0 ? `${row.expenseSharePct}%` : '-'}
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                  {isLast && categorySummaryRows.length > 0 && (
                    <tfoot>
                      <tr className="bg-stone-100 font-bold text-stone-900">
                        {summaryLeadingColSpan > 0 && (
                          <td colSpan={summaryLeadingColSpan} className="px-2 py-1.5 text-right whitespace-nowrap">
                            {language === 'ne' ? 'जम्मा रकम (Total)' : 'Total'}
                          </td>
                        )}
                        {visibleSummaryCols.count && (
                          <td className="px-2 py-1.5 text-center tabular-nums">{formatNumber(summaryGrandCount)}</td>
                        )}
                        {visibleSummaryCols.expense && (
                          <td className="px-2 py-1.5 text-right text-rose-700 tabular-nums whitespace-nowrap">
                            {formatCurrency(summaryGrandExpense)}
                          </td>
                        )}
                        {visibleSummaryCols.income && (
                          <td className="px-2 py-1.5 text-right text-emerald-700 tabular-nums whitespace-nowrap">
                            {formatCurrency(summaryGrandIncome)}
                          </td>
                        )}
                        {visibleSummaryCols.share && (
                          <td className="px-2 py-1.5 text-right tabular-nums">100%</td>
                        )}
                      </tr>
                    </tfoot>
                  )}
                </table>
              ) : (
                <table
                  style={{ tableLayout: 'fixed' }}
                  className="w-full text-left border-collapse text-[11px] [&_th]:border [&_th]:border-stone-300 [&_td]:border [&_td]:border-stone-300"
                >
                  <colgroup>
                    {activeLedgerPrintableKeys.map((k) => {
                      const w = colWidths[`ledger_${k}`] ?? DEFAULT_COL_WIDTHS[`ledger_${k}`] ?? 120;
                      const pct = (w / Math.max(ledgerPrintableTotalWidth, 1)) * 100;
                      return <col key={k} style={{ width: `${pct.toFixed(2)}%` }} />;
                    })}
                  </colgroup>
                  <thead>
                    <tr className="bg-stone-100 text-stone-700 font-semibold">
                      {visibleLedgerCols.sn && <th className="px-1.5 py-1.5 text-center">{t.sn}</th>}
                      {visibleLedgerCols.date && <th className="px-2 py-1.5">{t.dateBS}</th>}
                      {visibleLedgerCols.category && (
                        <th className="px-2 py-1.5">
                          {language === 'ne' ? 'सामग्री / उप-वर्ग' : 'Item / Sub-Category'}
                        </th>
                      )}
                      {visibleLedgerCols.party && <th className="px-2 py-1.5">{t.partyOrPartner || 'Party / Partner'}</th>}
                      {visibleLedgerCols.account && <th className="px-2 py-1.5">{language === 'ne' ? 'खाता' : 'Account'}</th>}
                      {activeTab === 'ALL' ? (
                        <>
                          {visibleLedgerCols.debit && (
                            <th className="px-2 py-1.5 text-right text-rose-700">
                              {language === 'ne' ? 'डेबिट (खर्च)' : 'Debit (Dr.)'}
                            </th>
                          )}
                          {visibleLedgerCols.credit && (
                            <th className="px-2 py-1.5 text-right text-emerald-700">
                              {language === 'ne' ? 'क्रेडिट (आम्दानी/पूँजी)' : 'Credit (Cr.)'}
                            </th>
                          )}
                        </>
                      ) : (
                        visibleLedgerCols.amount && <th className="px-2 py-1.5 text-right">{t.amount}</th>
                      )}
                      {visibleLedgerCols.notes && (
                        <th className="px-2 py-1.5">{language === 'ne' ? 'कैफियत' : 'Remarks / Notes'}</th>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {(pageRows as LedgerTransaction[]).map((tx, rowIdx) => {
                      const globalIdx = startIndex + rowIdx;
                      const isDebit = tx.type === 'EXPENSE';
                      const isCredit = tx.type === 'INCOME' || tx.type === 'CAPITAL_INFLOW';
                      const info = getPartyOrPartnerInfo(tx);
                      return (
                        <tr key={tx.id || globalIdx} style={{ height: `${rowHeightPx}px` }} className="bg-white">
                          {visibleLedgerCols.sn && (
                            <td className="px-1.5 py-1 text-center text-stone-600 tabular-nums">
                              {globalIdx + 1}
                            </td>
                          )}
                          {visibleLedgerCols.date && (
                            <td className="px-2 py-1 whitespace-nowrap text-stone-600 tabular-nums">
                              {formatDate(tx.dateBS)}
                            </td>
                          )}
                          {visibleLedgerCols.category && (
                            <td className="px-2 py-1 break-words leading-snug text-stone-800 font-medium">
                              {getDisplayCategory(tx)}
                            </td>
                          )}
                          {visibleLedgerCols.party && (
                            <td className="px-2 py-1 break-words leading-snug text-stone-700">
                              {info ? (
                                <span className="inline-flex flex-wrap items-center gap-1">
                                  <span className="font-semibold text-stone-900">{info.name}</span>
                                  <span
                                    className={`text-[9px] px-1 py-0.5 leading-none rounded border font-medium ${info.badgeColor}`}
                                  >
                                    {info.badgeLabel}
                                  </span>
                                </span>
                              ) : (
                                <span className="text-stone-400">-</span>
                              )}
                            </td>
                          )}
                          {visibleLedgerCols.account && (
                            <td className="px-2 py-1 break-words leading-snug text-stone-600">
                              {getAccountName(tx.accountId, tx.paymentMethod)}
                            </td>
                          )}
                          {activeTab === 'ALL' ? (
                            <>
                              {visibleLedgerCols.debit && (
                                <td className="px-2 py-1 text-right font-semibold tabular-nums whitespace-nowrap text-rose-600">
                                  {isDebit ? formatCurrency(tx.amount) : '-'}
                                </td>
                              )}
                              {visibleLedgerCols.credit && (
                                <td
                                  className={`px-2 py-1 text-right font-semibold tabular-nums whitespace-nowrap ${
                                    tx.type === 'CAPITAL_INFLOW' ? 'text-indigo-600' : 'text-emerald-600'
                                  }`}
                                >
                                  {isCredit ? formatCurrency(tx.amount) : '-'}
                                </td>
                              )}
                            </>
                          ) : (
                            visibleLedgerCols.amount && (
                              <td
                                className={`px-2 py-1 text-right font-semibold tabular-nums whitespace-nowrap ${
                                  tx.type === 'INCOME'
                                    ? 'text-emerald-600'
                                    : tx.type === 'CAPITAL_INFLOW'
                                    ? 'text-indigo-600'
                                    : 'text-rose-600'
                                }`}
                              >
                                {formatCurrency(tx.amount)}
                              </td>
                            )
                          )}
                          {visibleLedgerCols.notes && (
                            <td className="px-2 py-1 text-stone-700 break-words leading-snug">
                              {getDisplayNotes(tx) || '-'}
                            </td>
                          )}
                        </tr>
                      );
                    })}
                    {pageRows.length === 0 && (
                      <tr>
                        <td colSpan={activeLedgerPrintableKeys.length} className="p-6 text-center text-stone-500">
                          {t.noData}
                        </td>
                      </tr>
                    )}
                  </tbody>
                  {isLast && filteredTx.length > 0 && (
                    <tfoot>
                      <tr className="bg-stone-100 font-bold text-stone-900">
                        {ledgerLeadingColSpan > 0 && (
                          <td colSpan={ledgerLeadingColSpan} className="px-2 py-1.5 text-right whitespace-nowrap">
                            {language === 'ne' ? 'जम्मा रकम (Total)' : 'Total'}
                          </td>
                        )}
                        {activeTab === 'ALL' ? (
                          <>
                            {visibleLedgerCols.debit && (
                              <td className="px-2 py-1.5 text-right text-rose-700 tabular-nums whitespace-nowrap">
                                {formatCurrency(filteredDebitTotal)}
                              </td>
                            )}
                            {visibleLedgerCols.credit && (
                              <td className="px-2 py-1.5 text-right text-emerald-700 tabular-nums whitespace-nowrap">
                                {formatCurrency(filteredCreditTotal)}
                              </td>
                            )}
                          </>
                        ) : (
                          visibleLedgerCols.amount && (
                            <td
                              className={`px-2 py-1.5 text-right tabular-nums whitespace-nowrap ${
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
                        {visibleLedgerCols.notes && <td className="px-2 py-1.5"></td>}
                      </tr>
                    </tfoot>
                  )}
                </table>
              )}
            </div>

            <div className="pt-2 border-t border-stone-200 flex items-center justify-between text-[10px] text-stone-500">
              <span>{farmProfile.name || t.appTitle}</span>
              <span>
                {language === 'ne'
                  ? `पाना ${pageIndex + 1} / ${totalPages}`
                  : `Page ${pageIndex + 1} of ${totalPages}`}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
