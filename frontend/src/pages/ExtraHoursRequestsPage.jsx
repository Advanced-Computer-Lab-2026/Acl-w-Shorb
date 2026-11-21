// Advising student's approved extra-hours requests: view (R88), settle (R90-R93), documents (R94)
// and payment / deferred-charge history (R97). What can be done comes from the API's settlement.actionable.
import { useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { CreditCard, Eye, ReceiptText, RefreshCw, XCircle } from 'lucide-react';
import { extraHoursApi } from '../api/extraHoursApi';
import PageShell from '../components/PageShell';
import Alert from '../components/ui/Alert';
import Badge from '../components/ui/Badge';
import Button from '../components/ui/Button';
import EmptyState from '../components/ui/EmptyState';
import SettlementChoice from '../components/extra-hours/settlement/SettlementChoice';
import PaymentPanel from '../components/extra-hours/settlement/PaymentPanel';
import DeferralPanel from '../components/extra-hours/settlement/DeferralPanel';
import FinancialRecordsTable from '../components/extra-hours/settlement/FinancialRecordsTable';
import SettlementDocumentDialog from '../components/extra-hours/settlement/SettlementDocumentDialog';
import { SETTLEMENT_STATUSES } from '../constants/extraHours';
import useSettlementDocument from '../hooks/useSettlementDocument';
import errorMessage from '../utils/errorMessage';
import {
  afterAction, formatDate, formatMoney, paymentOutcome, settlementMessage, settlementSteps,
} from '../utils/extraHoursSettlement';

const STATUS_COLORS = {
  awaiting_payment_choice: 'amber', failed: 'red', cancelled: 'gray', paid: 'green',
  deferred_to_next_installment: 'indigo', refunded: 'violet',
};

function SettlementBadge({ settlement }) {
  const status = settlement?.status;
  return <Badge color={STATUS_COLORS[status] || 'gray'}>{SETTLEMENT_STATUSES[status] || status || 'Not recorded'}</Badge>;
}

function LoadingBlock({ label }) {
  return (
    <div role="status" className="space-y-4 rounded-2xl border border-gray-200 bg-white p-6">
      <p className="text-gray-600">{label}</p>
      <div aria-hidden="true" className="h-14 rounded-xl bg-gray-100 motion-safe:animate-pulse" />
      <div aria-hidden="true" className="h-14 rounded-xl bg-gray-100 motion-safe:animate-pulse" />
    </div>
  );
}

function LoadError({ title, message, onRetry }) {
  return (
    <section role="alert" className="space-y-4 rounded-xl border border-red-200 bg-red-50 p-6">
      <h2 className="text-lg font-semibold text-gray-900">{title}</h2>
      <p className="text-red-800">{message}</p>
      <Button variant="secondary" onClick={onRetry}>Try again</Button>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* R97 + per-request history                                           */
/* ------------------------------------------------------------------ */

function RecordsSection({ id, title, description, load, showRequest = false, refreshKey = 0, documents, emptyText, onLoaded }) {
  const [state, setState] = useState({ loading: true, records: null, error: '' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    load()
      .then((records) => { if (active) { setState({ loading: false, records, error: '' }); onLoaded?.(records); } })
      .catch((error) => {
        if (active) setState({ loading: false, records: null, error: errorMessage(error, 'The payment history could not be loaded.') });
      });
    return () => { active = false; };
    // `load` is recreated each render; the inputs that matter are the keys below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshKey, attempt]);

  return (
    <section aria-labelledby={id} className="space-y-4">
      <div>
        <h2 id={id} className="text-xl font-semibold text-gray-900">{title}</h2>
        <p className="mt-1 text-sm text-gray-500">{description}</p>
      </div>
      {state.loading && !state.records ? (
        <LoadingBlock label="Loading payment history…" />
      ) : state.error ? (
        <LoadError
          title="History unavailable"
          message={state.error}
          onRetry={() => { setState({ loading: true, records: null, error: '' }); setAttempt((n) => n + 1); }}
        />
      ) : !state.records.length ? (
        <p className="rounded-2xl border border-dashed border-gray-300 bg-white px-6 py-8 text-center text-sm text-gray-500">{emptyText}</p>
      ) : (
        <>
          <Alert>{documents.downloadError}</Alert>
          <FinancialRecordsTable
            records={state.records}
            showRequest={showRequest}
            caption={title}
            onView={documents.open}
            onDownload={documents.download}
            downloading={documents.downloading}
          />
        </>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* R88: list                                                           */
/* ------------------------------------------------------------------ */

function RequestList({ requests, documents }) {
  return (
    <div className="space-y-10">
      {!requests.length ? (
        <EmptyState
          icon={ReceiptText}
          title="No approved extra-hours requests"
          description="Requests appear here once your coordinator approves them."
        />
      ) : (
        <section aria-label="Approved extra-hours requests" className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
          <ul className="divide-y divide-gray-200">
            {requests.map((request) => (
              <li key={request.id}>
                <Link
                  to={`/student/extra-hours/${request.id}`}
                  className="block p-6 transition-colors duration-150 hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-600"
                >
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-lg font-semibold text-gray-900">{request.term?.name || 'Academic term unavailable'}</h2>
                        <SettlementBadge settlement={request.settlement} />
                        {request.settlement?.actionable && <Badge color="red">Action needed</Badge>}
                      </div>
                      <p className="text-gray-600">{request.requestedHours} credit hours · Approved {formatDate(request.approvedAt)}</p>
                    </div>
                    <div className="shrink-0 space-y-1 sm:text-right">
                      <p className="font-semibold tabular-nums text-gray-900">{formatMoney(request.totalCost, request.currency)}</p>
                      <span className="text-sm font-medium text-indigo-600">
                        {request.settlement?.actionable ? 'Settle request' : 'View request'}
                        <span className="sr-only"> for {request.term?.name || 'this term'}</span>
                      </span>
                    </div>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <RecordsSection
        id="all-records-title"
        title="Payment and deferred-charge history"
        description="Every payment attempt and installment charge across your extra-hours requests, with its settlement option and status."
        load={() => extraHoursApi.allFinancialHistory()}
        showRequest
        documents={documents}
        emptyText="No payments or deferred charges yet."
      />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* R88 detail + R90-R94                                                */
/* ------------------------------------------------------------------ */

function CostBreakdown({ request }) {
  return (
    <section aria-labelledby="cost-breakdown-title" className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
      <div className="space-y-1 border-b border-gray-200 p-6">
        <h2 id="cost-breakdown-title" className="text-xl font-semibold text-gray-900">Approved courses and costs</h2>
        <p className="text-sm text-gray-500">Prices are the rates saved when the coordinator approved this request.</p>
      </div>

      <div className="hidden sm:block">
        <table className="w-full table-fixed text-left">
          <caption className="sr-only">Approved extra-hours courses with credit hours, price per hour and subtotal in {request.currency}</caption>
          <thead className="bg-gray-50 text-sm text-gray-600">
            <tr>
              <th scope="col" className="w-2/5 px-6 py-4 font-medium">Course</th>
              <th scope="col" className="px-4 py-4 text-right font-medium">Credit hours</th>
              <th scope="col" className="px-4 py-4 text-right font-medium">Price per hour</th>
              <th scope="col" className="px-6 py-4 text-right font-medium">Subtotal</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200">
            {request.courses.map((course) => (
              <tr key={course.id}>
                <th scope="row" className="break-words px-6 py-5 font-normal">
                  <span className="block font-semibold text-gray-900">{course.courseCode}</span>
                  {course.courseName && <span className="mt-1 block text-gray-600">{course.courseName}</span>}
                </th>
                <td className="px-4 py-5 text-right align-top tabular-nums">{course.creditHours}</td>
                <td className="px-4 py-5 text-right align-top tabular-nums">{formatMoney(course.pricePerHour, request.currency)}</td>
                <td className="px-6 py-5 text-right align-top font-medium tabular-nums">{formatMoney(course.subtotal, request.currency)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className="divide-y divide-gray-200 sm:hidden" aria-label="Approved course costs">
        {request.courses.map((course) => (
          <li key={course.id} className="space-y-4 p-6">
            <div className="break-words">
              <h3 className="font-semibold text-gray-900">{course.courseCode}</h3>
              {course.courseName && <p className="mt-1 text-gray-600">{course.courseName}</p>}
            </div>
            <dl className="grid grid-cols-2 gap-4">
              <div>
                <dt className="text-sm text-gray-600">Credit hours</dt>
                <dd className="mt-1 tabular-nums">{course.creditHours}</dd>
              </div>
              <div>
                <dt className="text-sm text-gray-600">Price per hour</dt>
                <dd className="mt-1 tabular-nums">{formatMoney(course.pricePerHour, request.currency)}</dd>
              </div>
              <div className="col-span-2 flex flex-wrap justify-between gap-2">
                <dt className="text-gray-600">Subtotal</dt>
                <dd className="font-medium tabular-nums">{formatMoney(course.subtotal, request.currency)}</dd>
              </div>
            </dl>
          </li>
        ))}
      </ul>

      <dl className="flex flex-wrap items-center justify-between gap-4 border-t border-gray-200 bg-gray-50 p-6">
        <div>
          <dt className="text-gray-600">Total credit hours</dt>
          <dd className="mt-1 font-semibold tabular-nums">{request.requestedHours}</dd>
        </div>
        <div className="text-right">
          <dt className="text-gray-600">Total cost</dt>
          <dd className="mt-1 text-xl font-semibold tabular-nums text-gray-900">{formatMoney(request.totalCost, request.currency)}</dd>
        </div>
      </dl>
    </section>
  );
}

function deferralOutcome(result) {
  const c = result.confirmation || {};
  const due = c.installment?.dueDate ? `, due ${formatDate(c.installment.dueDate)}` : '';
  return {
    tone: 'success',
    text: `${formatMoney(c.amountDue)} was added to ${c.installment?.label || 'your next installment'}${due} (${c.reference}). Your approved courses are now active.`,
    document: c.recordId ? { recordId: c.recordId, label: 'View confirmation' } : null,
  };
}

function OutcomeAlert({ outcome, onViewDocument, onCheckAgain, checking }) {
  return (
    <Alert variant={outcome.tone}>
      <p>{outcome.text}</p>
      {(outcome.document || outcome.checkAgain) && (
        <div className="mt-2 flex flex-wrap gap-4">
          {outcome.document && (
            <button type="button" onClick={() => onViewDocument(outcome.document.recordId)} className={linkButton}>
              <Eye aria-hidden="true" className="h-4 w-4" />{outcome.document.label}
            </button>
          )}
          {outcome.checkAgain && (
            <button type="button" disabled={checking} onClick={() => onCheckAgain(outcome.checkAgain)} className={linkButton}>
              <RefreshCw aria-hidden="true" className="h-4 w-4" />Check again
            </button>
          )}
        </div>
      )}
    </Alert>
  );
}

const linkButton = 'inline-flex items-center gap-1.5 font-semibold underline underline-offset-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:cursor-not-allowed disabled:opacity-60';

function RequestDetail({ request: initialRequest, documents }) {
  const [request, setRequest] = useState(initialRequest);
  const [outcome, setOutcome] = useState(null); // { tone, text, document?, checkAgain?, top? }
  const [historyKey, setHistoryKey] = useState(0);
  const [searchParams, setSearchParams] = useSearchParams();
  // Back from Stripe: /student/extra-hours/:id?checkout=return|cancel&record=<attempt id>.
  const [stripeReturn] = useState(() => {
    const checkout = searchParams.get('checkout');
    const recordId = searchParams.get('record');
    return checkout && recordId ? { recordId, cancelled: checkout === 'cancel' } : null;
  });
  const [checking, setChecking] = useState(Boolean(stripeReturn));
  const [unfinishedCard, setUnfinishedCard] = useState(null); // a card attempt still open on Stripe
  const handledReturn = useRef(false);
  const steps = settlementSteps(request.settlement);
  const banner = settlementMessage(request.settlement);

  const update = (next) => setRequest((current) => ({ ...current, settlement: afterAction(current.settlement, next) }));
  const showPayment = (payment, top = false) => {
    update(payment);
    setOutcome({
      ...paymentOutcome(payment),
      document: payment.status === 'paid' && payment.recordId ? { recordId: payment.recordId, label: 'View receipt' } : null,
      top,
    });
    setHistoryKey((n) => n + 1);
  };

  // R91/R93: the server reads the card payment's real outcome from Stripe. Only sets state once it answers.
  const settleCheck = (recordId, cancelled) => extraHoursApi.confirmCardPayment(request.id, recordId, cancelled)
    .then((result) => {
      if (result.pending) {
        setOutcome({
          tone: 'notice',
          text: 'Stripe has not confirmed this card payment yet. If you finished paying, check again in a moment.',
          checkAgain: recordId,
          top: true,
        });
      } else {
        showPayment(result.payment, true);
        setUnfinishedCard(null);
      }
    })
    .catch((error) => {
      setOutcome({ tone: 'error', text: errorMessage(error, 'The card payment could not be confirmed with Stripe.'), checkAgain: recordId, top: true });
    })
    .finally(() => {
      setChecking(false);
      setHistoryKey((n) => n + 1);
    });

  const checkCardPayment = (recordId, cancelled = false) => {
    setChecking(true);
    settleCheck(recordId, cancelled);
  };

  useEffect(() => {
    if (!stripeReturn || handledReturn.current) return;
    handledReturn.current = true;
    setSearchParams({}, { replace: true });
    settleCheck(stripeReturn.recordId, stripeReturn.cancelled);
    // Runs once for the return URL; settleCheck only uses the ids passed in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const outcomeAlert = outcome && (
    <OutcomeAlert
      outcome={outcome}
      checking={checking}
      onViewDocument={(recordId) => documents.open(request.id, recordId)}
      onCheckAgain={(recordId) => checkCardPayment(recordId)}
    />
  );

  return (
    <div className="space-y-8">
      {checking && <Alert variant="notice" icon={RefreshCw}>Checking your card payment with Stripe…</Alert>}
      {outcome?.top && outcomeAlert}
      {banner && !outcome?.top && (
        <Alert variant={banner.tone}>
          <p className="font-semibold">{banner.title}</p>
          <p className="mt-0.5">{banner.text}</p>
        </Alert>
      )}
      {unfinishedCard && !checking && !outcome?.checkAgain && (
        <Alert variant="warning" icon={CreditCard}>
          <p className="font-semibold">A card payment you started on Stripe is not finished</p>
          <p className="mt-0.5">Check whether it went through, or cancel it to pay another way.</p>
          <div className="mt-2 flex flex-wrap gap-4">
            <button type="button" className={linkButton} onClick={() => checkCardPayment(unfinishedCard)}>
              <RefreshCw aria-hidden="true" className="h-4 w-4" />Check payment status
            </button>
            <button type="button" className={linkButton} onClick={() => checkCardPayment(unfinishedCard, true)}>
              <XCircle aria-hidden="true" className="h-4 w-4" />Cancel this card payment
            </button>
          </div>
        </Alert>
      )}

      <dl className="grid gap-6 rounded-2xl border border-gray-200 bg-white p-6 sm:grid-cols-3">
        <div>
          <dt className="text-sm text-gray-500">Academic term</dt>
          <dd className="mt-1 font-medium text-gray-900">{request.term?.name || 'Unavailable'}</dd>
        </div>
        <div>
          <dt className="text-sm text-gray-500">Approved by coordinator on</dt>
          <dd className="mt-1 font-medium text-gray-900">{formatDate(request.approvedAt)}</dd>
        </div>
        <div>
          <dt className="text-sm text-gray-500">Settlement status</dt>
          <dd className="mt-1"><SettlementBadge settlement={request.settlement} /></dd>
        </div>
      </dl>

      <CostBreakdown request={request} />

      {steps.canChoose && (
        <SettlementChoice
          key={request.settlement?.option || 'none'}
          request={request}
          isRetry={steps.isRetry}
          onSaved={(settlement) => { setOutcome(null); update(settlement); }}
        />
      )}
      {steps.canPay && <PaymentPanel request={request} isRetry={steps.isRetry} onResult={(payment) => showPayment(payment)} />}
      {steps.canDefer && (
        <DeferralPanel
          request={request}
          onConfirmed={(result) => {
            update(result.settlement);
            setOutcome(deferralOutcome(result));
            setHistoryKey((n) => n + 1);
          }}
        />
      )}

      {outcome && !outcome.top && outcomeAlert}

      <RecordsSection
        id="request-records-title"
        title="Payments and charges for this request"
        description="Every attempt is kept, including declined and cancelled card payments."
        load={() => extraHoursApi.financialHistory(request.id)}
        refreshKey={historyKey}
        documents={documents}
        emptyText="No payments or charges for this request yet."
        onLoaded={(records) => {
          const open = records.find((record) => record.status === 'initiated' && record.method === 'gateway');
          setUnfinishedCard(open ? open.id : null);
        }}
      />
    </div>
  );
}

function RequestsContent({ requestId }) {
  const [state, setState] = useState({ data: null, error: '', loading: true });
  const [attempt, setAttempt] = useState(0);
  const documents = useSettlementDocument();

  useEffect(() => {
    let cancelled = false;
    const load = requestId ? extraHoursApi.getApproved(requestId) : extraHoursApi.listApproved();
    load
      .then((data) => { if (!cancelled) setState({ data, error: '', loading: false }); })
      .catch((err) => {
        if (!cancelled) setState({ data: null, error: errorMessage(err, 'Could not load approved extra-hours requests.'), loading: false });
      });
    return () => { cancelled = true; };
  }, [requestId, attempt]);

  const retry = () => {
    setState({ data: null, error: '', loading: true });
    setAttempt((value) => value + 1);
  };

  return (
    <PageShell
      title={requestId ? 'Approved extra-hours request' : 'Extra hours'}
      description={requestId
        ? 'The approved courses and costs, how this request is settled, and its payment records.'
        : 'Your coordinator-approved extra-hours requests, how to settle them, and your payment history.'}
      backTo={requestId ? '/student/extra-hours' : '/student'}
      backLabel={requestId ? 'All extra-hours requests' : 'Back to dashboard'}
    >
      {state.loading ? (
        <LoadingBlock label="Loading approved extra-hours requests…" />
      ) : state.error ? (
        <LoadError title={requestId ? 'Request unavailable' : 'Requests could not be loaded'} message={state.error} onRetry={retry} />
      ) : requestId ? (
        <RequestDetail request={state.data} documents={documents} />
      ) : (
        <RequestList requests={state.data} documents={documents} />
      )}
      <SettlementDocumentDialog
        state={documents.state}
        onClose={documents.close}
        onDownload={documents.download}
        downloading={documents.downloading}
        downloadError={documents.downloadError}
      />
    </PageShell>
  );
}

export default function ExtraHoursRequestsPage() {
  const { requestId } = useParams();
  return <RequestsContent key={requestId || 'list'} requestId={requestId} />;
}
