import TableLoading from '../../components/ui/TableLoading';
import { useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Download, FileText, GripVertical } from 'lucide-react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import StudentSettlement from '../../components/extra-hours/StudentSettlement';
import FinancialRecordsTable from '../../components/extra-hours/settlement/FinancialRecordsTable';
import { primaryButtonClass, secondaryButtonClass, textLinkClass } from '../../components/ui/oxford';
import { statusLabel } from '../../constants/extraHours';
import { EXTRA_HOURS_PAYMENT_METHOD_LABELS, EXTRA_HOURS_SETTLEMENT_OPTION_LABELS } from '../../constants/student';
import useAcademicTerms from '../../hooks/useAcademicTerms';
import useExtraHours from '../../hooks/useExtraHours';
import useSettlementDocument from '../../hooks/useSettlementDocument';
import { formatDate, formatMoney, settlementSteps } from '../../utils/extraHoursSettlement';
import { settlementDocumentContent } from '../../utils/settlementDocumentPdf';
import ExtraHoursRequestDrawer from './ExtraHoursRequestDrawer';
import { isExtraHoursSettlement } from './extraHoursView';

const sectionTitle = 'mb-3.5 font-serif text-2xl font-semibold leading-tight text-indigo-600';
const factsGrid = 'grid grid-cols-2 gap-x-5 gap-y-4 max-[490px]:gap-3';
const statusCopy = {
  pending: ['Awaiting approval', 'Your advisor submitted this request. The coordinator has yet to decide. No action is required from you.'],
  awaiting_payment_choice: ['Awaiting payment choice', 'The coordinator approved this request. Choose how to settle it to activate the additional hours and courses.', 'warning'],
  failed: ['Payment failed', 'Your request remains approved and unpaid. You can retry or choose another settlement option.', 'error'],
  cancelled: ['Payment cancelled', 'The payment attempt was cancelled. Your approved request remains unpaid.', 'warning'],
  paid: ['Paid', 'Your payment went through and the approved courses and credit hours are active.', 'success'],
  deferred_to_next_installment: ['Deferred to next installment', 'The charge was added to your next installment and the approved courses and credit hours are active.'],
  refunded: ['Refunded to wallet', 'The payment was refunded to your wallet and the approved extra hours were revoked.', 'success'],
  rejected: ['Rejected', 'The coordinator declined this request. No payment is due.', 'error'],
  withdrawn: ['Withdrawn', 'Your advisor withdrew this request before a decision was made.'],
  revoked: ['Request cancelled', 'The extra-hours request was cancelled.', 'warning'],
};

function DetailFacts({ fields }) {
  return (
    <dl className={factsGrid}>
      {fields.filter(([, value]) => value != null && value !== '').map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="text-xs text-muted">{label}</dt>
          <dd className="mt-0.5 text-sm font-medium text-ink [overflow-wrap:anywhere]">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function RequestTimeline({ history, decision }) {
  const hasDecision = history.some((event) => event.status === decision.status && ['approved', 'rejected'].includes(event.status));
  return (
    <aside className="extra-hours-request-drawer__timeline min-w-0">
      <section aria-labelledby="extra-hours-activity" className="extra-hours-request-drawer__section">
        <h2 id="extra-hours-activity" className={sectionTitle}>Decision &amp; activity history</h2>
        {history.length ? (
          <ol>
            {history.toReversed().map((event, index) => {
              const decisionEvent = ['approved', 'rejected'].includes(event.status);
              const titles = { approved: 'Approved by Coordinator', rejected: 'Rejected by Coordinator' };
              const title = event.status === 'pending' && !event.previousStatus ? 'Request submitted' : titles[event.status] ?? event.title;
              const note = decisionEvent && event.status === decision.status ? decision.note || event.note : event.note;
              return (
                <li key={event.key} className="relative ml-1.5 border-l border-[#c9d3e2] pb-5 pl-[23px] last:border-transparent last:pb-0">
                  <span aria-hidden="true" className={'absolute -left-[5px] top-1.5 size-[9px] rounded-full border ' + (index === 0 ? 'border-indigo-600 bg-indigo-600' : 'border-[#8191a8] bg-white')} />
                  <p className="text-[13px] font-semibold text-ink">{title}</p>
                  {event.timestamp && <time dateTime={event.timestamp} className="mt-0.5 block text-[11px] text-muted">{formatDate(event.timestamp)}</time>}
                  {event.by && <p className="mt-1 text-[13px] text-muted">{event.by}</p>}
                  {note && (decisionEvent ? <CoordinatorResponse note={note} /> : <p className="mt-1 whitespace-pre-wrap break-words text-[13px] text-muted">{note}</p>)}
                </li>
              );
            })}
          </ol>
        ) : <p className="text-sm text-muted">No activity recorded.</p>}
        {!hasDecision && decision.note && <CoordinatorResponse note={decision.note} />}
      </section>
    </aside>
  );
}

function CoordinatorResponse({ note }) {
  return (
    <div className="mt-2 border-l-2 border-[#c9d3e2] bg-[#f5f7fa] px-3 py-2 text-[13px] text-ink">
      <p className="font-semibold">Coordinator response</p>
      <p className="whitespace-pre-wrap break-words">{note}</p>
    </div>
  );
}

const tableAmount = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 2 });

function RequestedCourses({ request }) {
  const { courses, currency, decision, requestedHours, totalCost } = request;
  const formatAmount = (amount) => Number.isFinite(amount) ? tableAmount.format(amount) : '—';

  return (
    <section aria-labelledby="extra-hours-requested-courses" className="extra-hours-request-drawer__section">
      <h2 id="extra-hours-requested-courses" className={sectionTitle}>Requested courses</h2>
      <div className="overflow-x-auto">
        <table className="extra-hours-request-drawer__courses w-full text-[13px]">
          <thead>
            <tr>
              <th scope="col">Course</th>
              <th scope="col">Hours</th>
              <th scope="col">{currency} / hr</th>
              <th scope="col">{currency} subtotal</th>
            </tr>
          </thead>
          <tbody>
            {courses.map((course) => (
              <tr key={course._id ?? course.course}>
                <th scope="row">
                  <p className="font-semibold">{course.courseName || course.courseCode}</p>
                  <p className="mt-0.5 text-[11px] font-normal text-muted">
                    {[course.courseName && course.courseCode, typeof course.isRepeated === 'boolean' && (course.isRepeated ? 'Repeated course' : 'New course')].filter(Boolean).join(' · ')}
                  </p>
                </th>
                <td>{course.creditHours}</td>
                <td>{formatAmount(course.pricePerHour)}</td>
                <td>{formatAmount(course.subtotal)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">{decision.status === 'pending' ? 'Estimated total' : 'Total requested cost'}</th>
              <td>{requestedHours}</td>
              <td />
              <td>{formatAmount(totalCost)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      {decision.status === 'rejected' && <p className="mt-2 text-xs text-muted">No payment is due for this request.</p>}
    </section>
  );
}

const matchingRecords = {
  paid: ['succeeded'],
  deferred_to_next_installment: ['outstanding', 'settled'],
  refunded: ['refunded'],
  failed: ['failed'],
  cancelled: ['cancelled', 'voided'],
};

function settlementFacts(request, settlement, records, history, statusText) {
  const status = settlement.status;
  const record = records.find((item) => item.id === request.settlement.activeRecord)
    ?? records.find((item) => matchingRecords[status]?.includes(item.status));
  const refundAt = history.findLast((event) => event.status === 'refunded' && event.timestamp)?.timestamp;
  const money = (amount, currency = request.currency) => Number.isFinite(amount) ? formatMoney(amount, currency) : null;

  return [
    ['Settlement status', request.decision.status === 'pending' ? 'Not available until approval' : request.decision.status === 'approved' ? statusText : statusLabel(status)],
    ['Settlement option', EXTRA_HOURS_SETTLEMENT_OPTION_LABELS[settlement.option] ?? (request.decision.status === 'approved' ? 'Not selected' : 'Not applicable')],
    ['Payment method', EXTRA_HOURS_PAYMENT_METHOD_LABELS[record?.method]],
    [record?.kind === 'deferred_charge' ? 'Deferred-charge reference' : 'Transaction reference', record?.transactionReference || record?.reference],
    ...((status === 'deferred_to_next_installment' && record?.kind === 'deferred_charge') ? [
      [record.status === 'outstanding' ? 'Amount due at installment' : 'Amount added to installment', money(record.amount, record.currency)],
      ['Related installment', record.installment?.label],
      ['Installment due date', record.installment?.dueDate && formatDate(record.installment.dueDate)],
      ['Confirmation date', record.confirmedAt && formatDate(record.confirmedAt)],
    ] : []),
    ...(status === 'paid' ? [
      ['Amount paid', money(record?.amount ?? request.totalCost, record?.currency)],
      ['Payment date', (record?.paidAt || request.settlement.settledAt) && formatDate(record?.paidAt || request.settlement.settledAt)],
    ] : []),
    ...(status === 'refunded' ? [
      ['Refunded amount', money(record?.amount ?? request.totalCost, record?.currency)],
      ['Refund date', refundAt && formatDate(refundAt)],
    ] : []),
    ['Outstanding amount', settlement.actionable === true ? money(request.totalCost) : null],
  ];
}

function SettlementDocuments({ records, documents }) {
  const { state } = documents;
  const preview = state.document ? settlementDocumentContent(state.document) : null;
  const available = records.filter((record) => record.hasDocument);
  return (
    <>
      {available.map((record) => {
        const title = record.kind === 'deferred_charge' ? 'Deferred-payment confirmation' : 'Payment receipt';
        const expanded = state.open && state.target?.recordId === record.id;
        return (
          <div key={record.id} className="mt-4 flex flex-wrap items-center gap-3 border border-[#c9d3e2] px-3 py-2">
            <FileText aria-hidden="true" className="size-4 shrink-0 text-indigo-600" />
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-semibold text-indigo-600">{title}</p>
              <p className="break-all text-[11px] text-muted">{record.reference}</p>
            </div>
            <div className="flex flex-wrap items-center gap-x-3">
              <button type="button" aria-expanded={expanded} className={textLinkClass} onClick={() => expanded ? documents.close() : documents.open(record.requestId, record.id)}>
                {expanded ? 'Hide' : 'View'}<span className="sr-only"> {title.toLowerCase()} {record.reference}</span>
              </button>
              <button type="button" disabled={documents.downloading === record.id} className={textLinkClass} onClick={() => documents.download(record.requestId, record.id)}>
                Download<Download aria-hidden="true" className="size-3.5" />
              </button>
            </div>
          </div>
        );
      })}
      {state.open && (
        <section aria-label="Settlement document preview" className="mt-3 border border-rule bg-canvas p-3">
          {state.loading && <p role="status" className="text-sm text-muted">Loading document…</p>}
          {state.error && <p role="alert" className="text-sm text-maroon">{state.error}</p>}
          {preview && (
            <>
              <h3 className="mb-3 font-serif text-lg font-semibold text-indigo-600">{preview.title}</h3>
              <DetailFacts fields={[['Reference', state.document.reference], ...preview.settlement]} />
            </>
          )}
        </section>
      )}
      {documents.downloadError && <p role="alert" className="mt-2 text-sm text-maroon">{documents.downloadError}</p>}
    </>
  );
}

function SettlementDetails({ request, settlement, history, statusText, financial }) {
  const documents = useSettlementDocument();
  const records = financial?.data ?? [];
  const fields = settlementFacts(request, settlement, records, history, statusText);
  return (
    <section aria-labelledby="extra-hours-settlement-details" className="extra-hours-request-drawer__section">
      <h2 id="extra-hours-settlement-details" className={sectionTitle}>Settlement details</h2>
      <DetailFacts fields={fields} />

      {financial?.error && <div role="alert" className="mt-3 text-sm text-maroon">
        <p>{financial.error}</p>
        <button type="button" className={textLinkClass} onClick={financial.reload}>Try again</button>
      </div>}
      <TableLoading loading={Boolean(financial?.loading) && !records.length} initialHeight={230} label="Loading payment records">
      <SettlementDocuments records={records} documents={documents} />
      {records.length > 1 && (
        <details className="mt-3">
          <summary className="cursor-pointer text-xs font-semibold text-indigo-600">Payment and charge history</summary>
          <div className="mt-3">
            <FinancialRecordsTable records={records} caption="Payment and charge history"
              onView={documents.open} onDownload={documents.download} downloading={documents.downloading} />
          </div>
        </details>
      )}
      </TableLoading>
    </section>
  );
}

function RequestDetails({ request, history, settleTo, listState, onClose, fromSettlement, approved, financial }) {
  const { terms, loading: termsLoading } = useAcademicTerms();
  const { courses, decision, requestedBy } = request;
  const settlement = approved?.data?.settlement ?? request.settlement;
  const termName = approved?.data?.term?.name ?? terms.find((term) => term._id === request.term)?.name;
  const title = courses.map((course) => course.courseName || course.courseCode).join(' / ');
  const revoked = Boolean(request.revokedAt);
  const cancelled = revoked || Boolean(request.cancellation?.cancelledAt);
  const active = !revoked && ['paid', 'deferred_to_next_installment'].includes(settlement.status);
  const impact = revoked ? 'Extra hours revoked' : active ? 'Extra hours activated' : 'Extra hours not activated';
  const status = decision.status === 'approved' && settlement.status !== 'not_applicable' ? settlement.status : decision.status;
  const [statusText] = statusCopy[status === 'cancelled' && cancelled ? 'revoked' : status] ?? [statusLabel(status)];
  const canSettle = settleTo && settlementSteps(approved?.data?.settlement).canChoose;

  return (
    <article className="extra-hours-request-drawer__article">
      <header className="border-b border-rule pb-5">
        <h2 className="extra-hours-request-drawer__title font-serif font-semibold leading-tight text-indigo-600">{title || 'Extra-hours request'}</h2>
      </header>
      <div className="mt-[3px]">
        <div className="min-w-0">
          <section aria-labelledby="extra-hours-overview" className="extra-hours-request-drawer__section">
            <h2 id="extra-hours-overview" className={sectionTitle}>Request overview</h2>
            <DetailFacts fields={[
              ['Requesting advisor', requestedBy?.fullName || 'Not recorded'],
              ['Submitted on', formatDate(request.createdAt)],
              ['Academic term', termName || (termsLoading || approved?.loading ? 'Loading…' : 'Not recorded')],
              ['Coordinator decision', decision.status === 'pending' ? 'Pending' : statusLabel(decision.status)],
              ['Requested credit hours', String(request.requestedHours) + ' hours'],
              ['Academic impact', impact],
            ]} />
          </section>
          <RequestedCourses request={request} />
          {decision.status === 'approved' && <SettlementDetails request={request} settlement={settlement} history={history} statusText={statusText} financial={financial} />}
        </div>
        <RequestTimeline history={history} decision={decision} />
      </div>
      <footer className="sticky bottom-0 z-10 mt-auto flex flex-wrap items-center justify-end gap-3 border-t border-rule bg-white py-4">
        {approved?.error && <div role="alert" className="mr-auto text-sm text-maroon">
          <p>{approved.error}</p>
          <button type="button" className={textLinkClass} onClick={approved.reload}>Try again</button>
        </div>}
        {canSettle
          ? <Link to={settleTo} state={listState} className={primaryButtonClass}>Review &amp; settle <ArrowRight aria-hidden="true" className="size-4" /></Link>
          : <button type="button" className={secondaryButtonClass} onClick={onClose}>{fromSettlement ? 'Back to settlement' : 'Close request'}</button>}
      </footer>
    </article>
  );
}

function ApprovedRequestDetails(props) {
  const approved = useExtraHours('getApproved', props.request._id);
  const financial = useExtraHours('financialHistory', props.request._id);
  return <RequestDetails {...props} approved={approved} financial={financial} />;
}

function RequestDetailsTab({ onOpen, preview, onDrag, onCancelDrag }) {
  const drag = useRef(null);
  const suppressClick = useRef(false);
  const offset = preview?.returning ? 0 : preview?.distance ?? 0;

  function startDrag(event) {
    if (!event.isPrimary || event.button !== 0) return;
    suppressClick.current = false;
    const root = document.documentElement;
    const drawerWidth = Math.min(root.clientWidth, 50 * parseFloat(getComputedStyle(root).fontSize));
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, drawerWidth };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function moveDrag(event) {
    if (drag.current?.id !== event.pointerId) return;
    const distance = drag.current.x - event.clientX;
    const vertical = Math.abs(event.clientY - drag.current.y);
    if (Math.max(Math.abs(distance), vertical) > 6) suppressClick.current = true;
    onDrag(distance > vertical && distance > 6 ? Math.min(distance, drag.current.drawerWidth) : 0);
  }

  function endDrag(event) {
    if (drag.current?.id !== event.pointerId) return;
    const distance = drag.current.x - event.clientX;
    const vertical = Math.abs(event.clientY - drag.current.y);
    const { drawerWidth } = drag.current;
    drag.current = null;
    if (distance >= drawerWidth / 2 && distance > vertical) {
      suppressClick.current = true;
      onOpen(Math.min(distance, drawerWidth));
    } else onCancelDrag();
  }

  function cancelDrag(event) {
    if (drag.current?.id !== event.pointerId) return;
    drag.current = null;
    suppressClick.current = true;
    onCancelDrag();
  }

  return (
    <button
      type="button"
      className="extra-hours-drawer-handle fixed right-0 top-[4.5rem] z-10 inline-flex min-h-11 cursor-grab touch-pan-y select-none items-center gap-2 rounded-l-sm bg-indigo-600 px-4 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 active:cursor-grabbing focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-white"
      style={{ transform: offset ? `translateX(-${offset}px)` : undefined }}
      data-returning={preview?.returning || undefined}
      aria-haspopup="dialog"
      onPointerDown={startDrag}
      onPointerMove={moveDrag}
      onPointerUp={endDrag}
      onPointerCancel={cancelDrag}
      onLostPointerCapture={cancelDrag}
      onClick={(event) => { if (event.detail === 0 || !suppressClick.current) onOpen(0); }}
    >
      <GripVertical aria-hidden="true" className="size-4" />
      View request details
    </button>
  );
}

export default function StudentExtraHoursRequest({ id, request, report, history, backTo, onSettlementChange }) {
  const [params] = useSearchParams();
  const { state } = useLocation();
  const navigate = useNavigate();
  const [preview, setPreview] = useState(null);
  const detailPath = `/extra-hours/${id}`;
  const settlePath = `${detailPath}?settle=1`;
  const settling = isExtraHoursSettlement(params);
  const drawerOpen = !settling || params.get('details') === '1';

  if (settling && request && request.decision.status !== 'approved') {
    return <Navigate to={detailPath} state={state} replace />;
  }

  const closeDrawer = () => {
    if (settling ? state?.fromSettlement : state?.fromExtraHoursList) navigate(-1);
    else navigate(settling ? settlePath : backTo, { replace: true, state });
  };

  const Details = request?.decision.status === 'approved' ? ApprovedRequestDetails : RequestDetails;
  const drawer = (drawerOpen || preview) && (
    <ExtraHoursRequestDrawer
      label="Extra-hours request details"
      onClose={closeDrawer}
      preview={drawerOpen ? null : preview}
      onPreviewClosed={() => setPreview(null)}
      reveal={drawerOpen ? state?.drawerReveal : 0}
    >
      {(close) => request ? (
        <Details request={request} history={history} settleTo={settling ? undefined : settlePath} listState={state} fromSettlement={settling} onClose={close} />
      ) : (
        <div className="px-5 py-6 sm:px-8">
          {report.error ? (
            <div role="alert">
              <p className="text-sm font-semibold text-maroon">{report.error}</p>
              <button type="button" className={textLinkClass} onClick={report.reload}>Try again</button>
            </div>
          ) : <p role="status" className="text-sm text-muted">Loading request details…</p>}
        </div>
      )}
    </ExtraHoursRequestDrawer>
  );

  if (!settling) return drawer;

  return (
    <div className="mx-auto max-w-[1100px] space-y-6 pt-9 sm:pt-0">
      <header>
        <div className="mb-3">
          <Link to={backTo} className={textLinkClass}><ArrowLeft aria-hidden="true" className="size-4" />Back to extra-hours requests</Link>
        </div>
        <h1 className="font-serif text-[32px] font-semibold leading-tight tracking-tight text-indigo-600 sm:text-[40px]">Settle extra-hours payment</h1>
      </header>
      <StudentSettlement request={{ id }} onSettlementChange={onSettlementChange} />
      <RequestDetailsTab
        preview={preview}
        onDrag={(distance) => setPreview(distance ? { distance } : null)}
        onCancelDrag={() => setPreview((current) => current && { ...current, returning: true })}
        onOpen={(distance) => {
          setPreview(null);
          navigate(`${settlePath}&details=1`, { state: { ...state, fromSettlement: true, drawerReveal: distance } });
        }}
      />
      {drawer}
    </div>
  );
}
