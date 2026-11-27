// R94: a payment receipt or a deferred-payment confirmation, with a PDF download.
// The two are rendered from the same content model as the PDF, so screen and file always agree.
import { Download, FileText } from 'lucide-react';
import Dialog from '../../ui/Dialog';
import Button from '../../ui/Button';
import Alert from '../../ui/Alert';
import { settlementDocumentContent } from '../../../utils/settlementDocumentPdf';

function Pairs({ title, rows }) {
  return (
    <section aria-label={title}>
      <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500">{title}</h3>
      <dl className="mt-2 divide-y divide-gray-100 rounded-xl border border-gray-200">
        {rows.map(([label, value]) => (
          <div key={label} className="grid gap-1 px-4 py-2.5 sm:grid-cols-[11rem_1fr] sm:gap-4">
            <dt className="text-sm text-gray-500">{label}</dt>
            <dd className="break-words text-sm font-medium text-gray-900">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export default function SettlementDocumentDialog({ state, onClose, onDownload, downloading, downloadError }) {
  const content = state.document ? settlementDocumentContent(state.document) : null;
  const target = state.target;

  return (
    <Dialog
      open={state.open}
      onClose={onClose}
      size="xl"
      title={content?.title || 'Settlement document'}
      description={content?.note}
      footer={(
        <>
          <Button variant="secondary" onClick={onClose}>Close</Button>
          {content && (
            <Button
              icon={Download}
              loading={downloading === target?.recordId}
              loadingText="Preparing PDF"
              onClick={() => onDownload(target.requestId, target.recordId)}
            >
              Download PDF
            </Button>
          )}
        </>
      )}
    >
      {state.loading && (
        <div role="status" className="space-y-3">
          <p className="text-sm text-gray-600">Loading the document…</p>
          <div aria-hidden="true" className="h-24 rounded-xl bg-gray-100 motion-safe:animate-pulse" />
        </div>
      )}
      <Alert>{state.error}</Alert>
      <Alert>{downloadError}</Alert>
      {content && (
        <>
          <div className="flex items-center gap-3 rounded-xl bg-indigo-50 px-4 py-3 text-indigo-900">
            <FileText aria-hidden="true" className="h-5 w-5 shrink-0" />
            <p className="text-sm font-medium">
              {state.document.isPaidReceipt ? 'Paid receipt' : 'Deferred-payment confirmation — not a paid receipt'}
            </p>
          </div>
          <Pairs title="Details" rows={content.details} />
          <Pairs title={content.settlementTitle} rows={content.settlement} />
          <section aria-label="Courses">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500">Courses</h3>
            <div className="mt-2">
              <table className="w-full table-fixed text-left text-xs sm:text-sm">
                <colgroup>
                  <col className="w-[34%]" />
                  <col className="w-[14%]" />
                  <col className="w-[26%]" />
                  <col className="w-[26%]" />
                </colgroup>
                <thead className="border-b border-indigo-600 text-muted">
                  <tr>
                    <th scope="col" className="py-2.5 pr-1 font-medium">Course</th>
                    <th scope="col" className="px-1 py-2.5 text-right font-medium">Hours</th>
                    <th scope="col" className="px-1 py-2.5 text-right font-medium">Per hour</th>
                    <th scope="col" className="py-2.5 pl-1 text-right font-medium">Subtotal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-rule">
                  {content.courses.length ? content.courses.map((course) => (
                    <tr key={course.code}>
                      <th scope="row" className="break-words py-3 pr-1 align-top font-normal">
                        <span className="block font-semibold text-ink">{course.name || course.code}</span>
                        {course.name && <span className="block text-muted">{course.code}</span>}
                      </th>
                      <td className="px-1 py-3 text-right align-top tabular-nums">{course.hours}</td>
                      <td className="break-words px-1 py-3 text-right align-top tabular-nums [overflow-wrap:anywhere]">{course.price}</td>
                      <td className="break-words py-3 pl-1 text-right align-top tabular-nums [overflow-wrap:anywhere]">{course.subtotal}</td>
                    </tr>
                  )) : (
                    <tr><td colSpan={4} className="px-4 py-3 text-gray-500">No course lines recorded.</td></tr>
                  )}
                </tbody>
                <tfoot className="border-t border-rule">
                  <tr>
                    <th scope="row" colSpan={3} className="py-3 pr-1 font-semibold text-indigo-600">{content.totalLabel}</th>
                    <td className="break-words py-3 pl-1 text-right font-semibold tabular-nums text-indigo-600 [overflow-wrap:anywhere]">{content.total}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>
        </>
      )}
    </Dialog>
  );
}
