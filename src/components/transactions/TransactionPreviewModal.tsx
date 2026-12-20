import { X, FileText } from 'lucide-react';
import { Transaction } from '../../types';
import { PartyOrPartnerInfo } from '../../lib/transactionDisplay';

interface TransactionPreviewModalProps {
  previewTx: Transaction | null;
  onClosePreview: () => void;
  onEditFromPreview: (tx: Transaction) => void;
  billPreviewModal: { url: string; name?: string; type?: string } | null;
  onCloseBillPreview: () => void;
  onOpenBillPreview: (bill: { url: string; name?: string; type?: string }) => void;
  getDisplayCategory: (tx: Transaction) => string;
  getDisplayNotes: (tx: Transaction) => string;
  getPartyOrPartnerInfo: (tx: Transaction) => PartyOrPartnerInfo | null;
  formatDate: (dateBS: string) => string;
  formatCurrency: (val: number) => string;
  t: any;
}

export default function TransactionPreviewModal({
  previewTx,
  onClosePreview,
  onEditFromPreview,
  billPreviewModal,
  onCloseBillPreview,
  onOpenBillPreview,
  getDisplayCategory,
  getDisplayNotes,
  getPartyOrPartnerInfo,
  formatDate,
  formatCurrency,
  t,
}: TransactionPreviewModalProps) {
  return (
    <>
      {/* Preview Modal */}
      {previewTx && (
        <div className="fixed inset-0 bg-stone-900/50 flex items-center justify-center p-3 sm:p-4 z-50">
          <div className="bg-white rounded-2xl w-full max-w-md max-h-[92dvh] flex flex-col shadow-xl overflow-hidden">
            <div
              className={`p-6 text-white ${
                previewTx.type === 'INCOME' ? 'bg-emerald-600' : 'bg-rose-600'
              } flex justify-between items-start`}
            >
              <div>
                <span className="text-white/80 text-sm font-medium uppercase tracking-wider">
                  {previewTx.type === 'INCOME' ? t.income : t.expense}
                </span>
                <h2 className="text-3xl font-bold mt-1">{formatCurrency(previewTx.amount)}</h2>
              </div>
              <button onClick={onClosePreview} className="text-white/80 hover:text-white p-1">
                <X size={24} />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-y-4 gap-x-6 text-sm">
                <div>
                  <p className="text-stone-500 mb-1">{t.dateBS}</p>
                  <p className="font-medium text-stone-900">{formatDate(previewTx.dateBS)}</p>
                </div>
                <div>
                  <p className="text-stone-500 mb-1">{t.category}</p>
                  <p className="font-medium text-stone-900">{getDisplayCategory(previewTx)}</p>
                </div>
                <div>
                  <p className="text-stone-500 mb-1">{t.paymentMethod}</p>
                  <p className="font-medium text-stone-900">
                    {previewTx.paymentMethod || 'CASH'}
                  </p>
                </div>
                <div>
                  <p className="text-stone-500 mb-1">{t.partyOrPartner || 'Party / Partner'}</p>
                  {(() => {
                    const info = getPartyOrPartnerInfo(previewTx);
                    if (!info) return <p className="font-medium text-stone-900">-</p>;
                    return (
                      <div className="flex items-center space-x-2">
                        <p className="font-semibold text-stone-900">{info.name}</p>
                        <span
                          className={`text-[11px] px-2 py-0.5 rounded-md border font-medium ${info.badgeColor}`}
                        >
                          {info.badgeLabel}
                        </span>
                      </div>
                    );
                  })()}
                </div>
              </div>

              {getDisplayNotes(previewTx) && (
                <div className="pt-4 border-t border-stone-100">
                  <p className="text-stone-500 text-sm mb-2">{t.notes || 'Notes'}</p>
                  <div className="bg-stone-50 p-4 rounded-xl text-stone-700 text-sm whitespace-pre-wrap">
                    {getDisplayNotes(previewTx)}
                  </div>
                </div>
              )}

              {previewTx.receiptUrl && (
                <div className="pt-4 border-t border-stone-100">
                  <p className="text-stone-500 text-sm mb-2">
                    {t.billAttached || 'Attached Bill / Receipt'}
                  </p>
                  <div
                    onClick={() =>
                      onOpenBillPreview({
                        url: previewTx.receiptUrl!,
                        name: previewTx.receiptName,
                        type: previewTx.receiptType,
                      })
                    }
                    className="rounded-xl border border-stone-200 overflow-hidden bg-stone-50 cursor-pointer hover:border-emerald-400 transition-colors"
                  >
                    {previewTx.receiptType === 'pdf' ? (
                      <div className="p-4 flex items-center justify-between text-sm text-rose-700 font-medium">
                        <span className="flex items-center gap-2">
                          <FileText size={18} /> {previewTx.receiptName || 'PDF Bill'}
                        </span>
                        <span className="text-xs underline">{t.viewBill || 'View'}</span>
                      </div>
                    ) : (
                      <img
                        src={previewTx.receiptUrl}
                        alt={previewTx.receiptName || 'Receipt'}
                        className="w-full max-h-48 object-contain bg-stone-100"
                      />
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="p-4 border-t border-stone-100 bg-stone-50 flex justify-end gap-3 shrink-0">
              <button
                onClick={() => {
                  onEditFromPreview(previewTx);
                  onClosePreview();
                }}
                className="px-4 py-2 text-blue-700 font-medium hover:bg-blue-100 rounded-xl transition-colors"
              >
                {t.edit || 'Edit'}
              </button>
              <button
                onClick={onClosePreview}
                className="px-4 py-2 bg-stone-200 text-stone-800 font-medium hover:bg-stone-300 rounded-xl transition-colors"
              >
                {t.cancel || 'Close'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bill Quick Lightbox Modal */}
      {billPreviewModal && (
        <div
          className="fixed inset-0 bg-stone-950/85 backdrop-blur-xs flex flex-col items-center justify-center p-4 z-[80]"
          onClick={onCloseBillPreview}
        >
          <div
            className="bg-white rounded-2xl w-full max-w-3xl max-h-[90dvh] flex flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-stone-200 bg-stone-50">
              <h3 className="font-bold text-stone-800 text-sm truncate">
                {billPreviewModal.name || t.billAttached || 'Bill / Receipt'}
              </h3>
              <button
                onClick={onCloseBillPreview}
                className="p-1.5 rounded-lg text-stone-500 hover:bg-stone-200"
              >
                <X size={18} />
              </button>
            </div>
            <div className="flex-1 overflow-auto p-4 bg-stone-100 flex items-center justify-center">
              {billPreviewModal.type === 'pdf' ? (
                <iframe
                  src={billPreviewModal.url}
                  title="Bill PDF"
                  className="w-full h-[70dvh] rounded-lg bg-white"
                />
              ) : (
                <img
                  src={billPreviewModal.url}
                  alt="Bill Preview"
                  className="max-w-full max-h-[75dvh] object-contain rounded-lg shadow-sm"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
