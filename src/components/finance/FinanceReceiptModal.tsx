import React from 'react';
import { FileText, X, Printer, FileDown, Loader2, Trash2 } from 'lucide-react';
import { Transaction } from '../../types';
import { LedgerTransaction } from '../../lib/financeExport';
import { PartyOrPartnerInfo } from '../../lib/transactionDisplay';

interface FinanceReceiptModalProps {
  language: 'en' | 'ne';
  t: any;
  farmProfile: {
    name?: string;
    address?: string;
    panNumber?: string;
    phone?: string;
  };
  previewTx: LedgerTransaction | null;
  setPreviewTx: (tx: LedgerTransaction | null) => void;
  receiptCardRef: React.RefObject<HTMLDivElement | null>;
  isExportingReceiptPdf: boolean;
  handleDownloadReceiptPDF: () => void;
  deleteTargetTx: LedgerTransaction | null;
  setDeleteTargetTx: (tx: LedgerTransaction | null) => void;
  isDeletingTx: boolean;
  handleConfirmDeleteTx: () => void;
  formatDate: (dateBS: string) => string;
  formatCurrency: (val: number) => string;
  getDisplayCategory: (tx: Transaction) => string;
  getDisplayNotes: (tx: Transaction) => string;
  getAccountName: (id?: string, method?: string) => string;
  getPartyOrPartnerInfo: (tx: Transaction) => PartyOrPartnerInfo | null;
  getPartyName: (id?: string) => string;
}

export default function FinanceReceiptModal({
  language,
  t,
  farmProfile,
  previewTx,
  setPreviewTx,
  receiptCardRef,
  isExportingReceiptPdf,
  handleDownloadReceiptPDF,
  deleteTargetTx,
  setDeleteTargetTx,
  isDeletingTx,
  handleConfirmDeleteTx,
  formatDate,
  formatCurrency,
  getDisplayCategory,
  getDisplayNotes,
  getAccountName,
  getPartyOrPartnerInfo,
  getPartyName,
}: FinanceReceiptModalProps) {
  return (
    <>
      {/* Preview Modal */}
      {previewTx && (
        <div className="fixed inset-0 bg-stone-900/50 flex items-center justify-center p-4 z-50 print:static print:bg-white print:p-0 print:block">
          <div
            ref={receiptCardRef}
            className="bg-white rounded-2xl w-full max-w-md p-6 shadow-xl relative print:shadow-none print:border print:border-stone-300 print:mx-auto"
          >
            <button
              data-pdf-exclude="true"
              onClick={() => setPreviewTx(null)}
              className="absolute top-4 right-4 text-stone-400 hover:text-stone-600 print:hidden"
            >
              <X size={20} />
            </button>
            {(farmProfile.name || farmProfile.address || farmProfile.panNumber || farmProfile.phone) && (
              <div className="hidden print:block text-center pb-3 mb-4 border-b border-stone-300">
                {farmProfile.name && <h2 className="text-lg font-extrabold text-stone-900">{farmProfile.name}</h2>}
                {farmProfile.address && <p className="text-xs font-medium text-stone-700">{farmProfile.address}</p>}
                {(farmProfile.panNumber || farmProfile.phone) && (
                  <p className="text-[11px] text-stone-600 mt-0.5">
                    {farmProfile.panNumber ? `${language === 'ne' ? 'प्यान नं.' : 'PAN'}: ${farmProfile.panNumber}` : ''}
                    {farmProfile.panNumber && farmProfile.phone ? ' · ' : ''}
                    {farmProfile.phone ? `${language === 'ne' ? 'फोन' : 'Phone'}: ${farmProfile.phone}` : ''}
                  </p>
                )}
              </div>
            )}
            <div className="text-center mb-6">
              <div className="w-12 h-12 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto mb-3 print:hidden">
                <FileText size={24} />
              </div>
              <h2 className="text-xl font-bold text-stone-800">
                {language === 'ne' ? 'कारोबार रसिद' : 'Transaction Receipt'}
              </h2>
              <p className="text-stone-500 text-sm">{formatDate(previewTx.dateBS)}</p>
            </div>

            <div className="space-y-4">
              <div className="flex justify-between pb-3 border-b border-stone-100">
                <span className="text-stone-500">{t.type || 'Type'}</span>
                <span
                  className={`font-medium ${
                    previewTx.type === 'INCOME'
                      ? 'text-emerald-600'
                      : previewTx.type === 'CAPITAL_INFLOW'
                      ? 'text-indigo-600'
                      : 'text-rose-600'
                  }`}
                >
                  {previewTx.type === 'INCOME'
                    ? t.income
                    : previewTx.type === 'CAPITAL_INFLOW'
                    ? t.capitalInflow || 'Capital'
                    : t.expense}
                </span>
              </div>
              <div className="flex justify-between pb-3 border-b border-stone-100">
                <span className="text-stone-500">Category</span>
                <span className="font-medium text-stone-800">
                  {getDisplayCategory(previewTx)}
                </span>
              </div>
              <div className="flex justify-between pb-3 border-b border-stone-100">
                <span className="text-stone-500">Amount</span>
                <span className="font-bold text-stone-900">{formatCurrency(previewTx.amount)}</span>
              </div>
              <div className="flex justify-between pb-3 border-b border-stone-100">
                <span className="text-stone-500">Payment Account</span>
                <span className="font-medium text-stone-800">
                  {getAccountName(previewTx.accountId, previewTx.paymentMethod)}
                </span>
              </div>
              {(() => {
                const info = getPartyOrPartnerInfo(previewTx);
                if (!info && !previewTx.partyId) return null;
                return (
                  <div className="flex justify-between items-center pb-3 border-b border-stone-100">
                    <span className="text-stone-500">{t.partyOrPartner || 'Party / Partner'}</span>
                    <div className="flex items-center space-x-2">
                      <span className="font-semibold text-stone-900">
                        {info ? info.name : getPartyName(previewTx.partyId)}
                      </span>
                      {info && (
                        <span className={`text-[11px] px-2 py-0.5 rounded-md border font-medium ${info.badgeColor}`}>
                          {info.badgeLabel}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })()}
              {getDisplayNotes(previewTx) && (
                <div className="pt-2">
                  <span className="block text-stone-500 text-sm mb-1">Remarks/Notes</span>
                  <p className="text-stone-800 bg-stone-50 p-3 rounded-xl text-sm">{getDisplayNotes(previewTx)}</p>
                </div>
              )}
            </div>

            <div data-pdf-exclude="true" className="mt-8 flex space-x-2 print:hidden">
              <button
                onClick={() => window.print()}
                className="flex-1 py-2.5 bg-stone-800 hover:bg-stone-900 text-white font-medium rounded-xl transition-colors flex items-center justify-center gap-1.5 text-sm"
              >
                <Printer size={16} />
                <span>{language === 'ne' ? 'प्रिन्ट' : 'Print'}</span>
              </button>
              <button
                onClick={handleDownloadReceiptPDF}
                disabled={isExportingReceiptPdf}
                className="flex-1 py-2.5 bg-rose-600 hover:bg-rose-700 text-white font-medium rounded-xl transition-colors flex items-center justify-center gap-1.5 text-sm disabled:opacity-60"
              >
                {isExportingReceiptPdf ? <Loader2 size={16} className="animate-spin" /> : <FileDown size={16} />}
                <span>PDF</span>
              </button>
              <button
                onClick={() => setPreviewTx(null)}
                className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-medium rounded-xl transition-colors text-sm"
              >
                {t.close || 'Close'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Transaction Confirmation Modal */}
      {deleteTargetTx && (
        <div className="fixed inset-0 bg-stone-900/60 flex items-center justify-center p-4 z-50 print:hidden">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center gap-3 text-rose-700">
              <div className="p-2.5 rounded-xl bg-rose-100">
                <Trash2 size={20} />
              </div>
              <h3 className="text-lg font-bold text-stone-800">{t.delete}</h3>
            </div>
            <p className="text-sm text-stone-600 leading-relaxed">
              {language === 'ne'
                ? 'के तपाईं यो कारोबार मेटाउन चाहनुहुन्छ? यसले सम्बन्धित खाता र पार्टीको बाँकी रकम स्वतः सच्याउनेछ।'
                : 'Are you sure you want to delete this transaction? This will automatically reverse the linked account and party balance.'}
            </p>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTargetTx(null)}
                disabled={isDeletingTx}
                className="px-4 py-2 rounded-xl text-sm font-medium text-stone-600 hover:bg-stone-100"
              >
                {t.cancel}
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteTx}
                disabled={isDeletingTx}
                className="px-4 py-2 rounded-xl text-sm font-semibold bg-rose-600 hover:bg-rose-700 text-white disabled:opacity-60"
              >
                {isDeletingTx
                  ? language === 'ne'
                    ? 'मेटाउँदैछ...'
                    : 'Deleting...'
                  : t.delete}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
