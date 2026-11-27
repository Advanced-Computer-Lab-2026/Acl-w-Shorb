// Advising student's settlement of an approved extra-hours request, shown on the shared request page
// (/extra-hours/:id): choose (R90), pay by wallet or card through Stripe (R91, R93), add to the next
// installment (R92), documents (R94) and this request's payment records. The server decides what is still
// possible (settlement.actionable, from GET /extra-hours-requests/mine/:id).
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowLeft, Check, CreditCard, Eye, RefreshCw, XCircle } from 'lucide-react';
import { extraHoursApi } from '../../api/extraHoursApi';
import { statusLabel } from '../../constants/extraHours';
import { EXTRA_HOURS_SETTLEMENT_OPTIONS as OPTIONS, EXTRA_HOURS_SETTLEMENT_STATUS as STATUS } from '../../constants/student';
import Alert from '../ui/Alert';
import Button from '../ui/Button';
import SettlementChoice from './settlement/SettlementChoice';
import PaymentPanel from './settlement/PaymentPanel';
import DeferralPanel from './settlement/DeferralPanel';
import RecordsSection from './settlement/RecordsSection';
import SettlementDocumentDialog from './settlement/SettlementDocumentDialog';
import useSettlementDocument from '../../hooks/useSettlementDocument';
import errorMessage from '../../utils/errorMessage';
import {
  afterAction, formatDate, formatMoney, paymentOutcome, settlementMessage, settlementSteps,
} from '../../utils/extraHoursSettlement';

const linkButton = 'inline-flex items-center gap-1.5 font-semibold underline underline-offset-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:cursor-not-allowed disabled:opacity-60';

function SettlementSteps({ labels, current, complete }) {
  return (
    <ol aria-label="Settlement steps" className="flex gap-2 border-b border-rule px-4 py-5 sm:gap-3 sm:px-8">
      {labels.map((label, index) => {
        const done = complete || index < current;
        const active = !complete && index === current;
        const markerColor = done ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
          : active ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300 text-muted';
        return (
          <li
            key={label}
            aria-current={active ? 'step' : undefined}
            className={`flex min-w-0 flex-1 flex-col gap-1.5 text-xs leading-tight sm:flex-row sm:items-center sm:gap-2.5 sm:[&:not(:last-child)]:after:min-w-2 sm:[&:not(:last-child)]:after:flex-1 sm:[&:not(:last-child)]:after:border-t sm:[&:not(:last-child)]:after:border-rule ${active ? 'font-semibold text-indigo-600' : 'text-muted'}`}
          >
            <span aria-hidden="true" className={`grid size-7 shrink-0 place-items-center rounded-full border font-semibold ${markerColor}`}>{done ? <Check className="size-4" /> : index + 1}</span>
            <span>{label}{done && <span className="sr-only"> completed</span>}</span>
          </li>
        );
      })}
    </ol>
  );
}

function RequestSummary({ request }) {
  const { courses = [], settlement, currency } = request;
  const rates = [...new Set(courses.map((course) => course.pricePerHour))];
  const totalLabel = { [STATUS.PAID]: 'Amount paid', [STATUS.DEFERRED]: 'Deferred amount' }[settlement.status] ?? 'Total amount';
  return (
    <aside aria-labelledby="settlement-summary" className="min-w-0 border-t-[3px] border-indigo-600 bg-white p-5 sm:p-6 lg:col-start-2 lg:row-start-1">
      <h2 id="settlement-summary" className="font-serif text-2xl font-semibold leading-tight text-indigo-600">Request summary</h2>
      <ul className="mt-4 space-y-2">
        {courses.map((course) => (
          <li key={course.id ?? course.courseCode} className="break-words">
            <p className="text-sm font-semibold text-indigo-600">{course.courseName || course.courseCode}</p>
            {course.courseName && <p className="text-xs text-muted">{course.courseCode}</p>}
          </li>
        ))}
      </ul>
      {request.term?.name && <p className="mt-2 text-xs text-muted">{request.term.name}</p>}
      <dl className="mt-4 space-y-2 border-t border-rule py-3 text-sm">
        <div className="hidden justify-between gap-3 lg:flex"><dt className="text-muted">Extra credit hours</dt><dd className="font-medium tabular-nums">{request.requestedHours}</dd></div>
        {rates.length === 1 && (
          <div className="hidden justify-between gap-3 lg:flex"><dt className="text-muted">Rate per credit hour</dt><dd className="text-right font-medium tabular-nums">{formatMoney(rates[0], currency)}</dd></div>
        )}
        {rates.length > 1 && courses.map((course) => (
          <div key={course.id ?? course.courseCode} className="hidden justify-between gap-3 lg:flex"><dt className="text-muted">{course.courseCode} per hour</dt><dd className="text-right font-medium tabular-nums">{formatMoney(course.pricePerHour, currency)}</dd></div>
        ))}
        <div className="!mt-0 lg:!mt-3 lg:border-t lg:border-indigo-600 lg:pt-3">
          <dt className="text-xs text-muted">{totalLabel}</dt>
          <dd className="mt-1 break-words font-serif text-[30px] font-semibold leading-tight text-indigo-600">{formatMoney(request.totalCost, currency)}</dd>
        </div>
      </dl>
      <p className="mt-2 hidden border-t border-rule pt-3 text-xs font-medium text-muted lg:block">{statusLabel(settlement.status)}</p>
    </aside>
  );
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

function deferralOutcome(result) {
  const c = result.confirmation || {};
  const due = c.installment?.dueDate ? `, due ${formatDate(c.installment.dueDate)}` : '';
  return {
    tone: 'success',
    text: `${formatMoney(c.amountDue)} was added to ${c.installment?.label || 'your next installment'}${due} (${c.reference}). Your approved courses are now active.`,
    document: c.recordId ? { recordId: c.recordId, label: 'View confirmation' } : null,
  };
}

function Settlement({ approved, onSettlementChange, documents }) {
  const [request, setRequest] = useState(approved);
  const [editingChoice, setEditingChoice] = useState(false);
  const [outcome, setOutcome] = useState(null); // { tone, text, document?, checkAgain?, top? }
  const [historyKey, setHistoryKey] = useState(0);
  const [searchParams, setSearchParams] = useSearchParams();
  // Back from Stripe: /extra-hours/:id?checkout=return|cancel&record=<attempt id>.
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
  const showBanner = request.installment || !steps.canChoose || request.settlement.status === 'awaiting_payment_choice' && steps.canPay;
  const hasDeferralPanel = steps.canDefer && Boolean(request.installment);
  const hasNextPanel = steps.canPay || hasDeferralPanel;
  const choosing = steps.canChoose && (editingChoice || !hasNextPanel);
  const firstChoice = choosing && !request.settlement.option && request.settlement.status === STATUS.AWAITING_PAYMENT_CHOICE;
  const complete = [STATUS.PAID, STATUS.DEFERRED].includes(request.settlement.status);
  const labels = request.settlement.option === OPTIONS.DEFER
    ? ['Payment choice', 'Confirmation'] : ['Payment choice', 'Payment method', 'Payment result'];
  const activeStep = steps.canChoose ? Number(!choosing) : labels.length - 1;
  const stationBody = useRef(null);
  const lastStation = useRef({ activeStep, complete });

  useEffect(() => {
    if (lastStation.current.activeStep === activeStep && lastStation.current.complete === complete) return;
    lastStation.current = { activeStep, complete };
    stationBody.current?.focus();
  }, [activeStep, complete]);

  const update = (next) => {
    const settlement = afterAction(request.settlement, next);
    setRequest((current) => ({ ...current, settlement }));
    onSettlementChange?.(settlement);
  };
  const showPayment = (payment, top = false) => {
    update(payment);
    const message = paymentOutcome(payment);
    setOutcome(message && {
      ...message,
      document: payment.recordStatus === 'succeeded' && payment.recordId ? { recordId: payment.recordId, label: 'View receipt' } : null,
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
    setSearchParams({ settle: '1' }, { replace: true });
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
    <div className="space-y-6">
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_17rem] xl:grid-cols-[minmax(0,1fr)_19.375rem]">
        <RequestSummary request={request} />
        <div className="min-w-0 border-t-[3px] border-indigo-600 bg-white lg:col-start-1 lg:row-start-1">
          {(steps.canChoose || complete) && <SettlementSteps labels={labels} current={activeStep} complete={complete} />}
          <div ref={stationBody} role="group" tabIndex={-1} aria-label="Current settlement step" className="space-y-5 px-4 py-6 outline-none sm:px-8 sm:py-7">
            {complete && (
              <header>
                <span aria-hidden="true" className="mb-3 grid size-11 place-items-center rounded-full border border-emerald-200 bg-emerald-50 text-emerald-800"><Check className="size-6" /></span>
                <h2 className="font-serif text-[28px] font-semibold leading-tight text-indigo-600">
                  {request.settlement.status === STATUS.DEFERRED ? 'Installment confirmed' : 'Payment completed'}
                </h2>
              </header>
            )}
            {checking && <Alert variant="notice" icon={RefreshCw}>Checking your card payment with Stripe…</Alert>}
            {outcome?.top && outcomeAlert}
            {showBanner && banner && !firstChoice && !outcome?.top && (
              <Alert variant={banner.tone}>
                <p className="font-semibold">{banner.title}</p>
                <p className="mt-0.5">{banner.text}</p>
              </Alert>
            )}
            {!steps.canChoose && !banner && !outcome && !checking && (
              <p className="text-sm text-muted">{statusLabel(request.settlement.status)}</p>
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

            {steps.canChoose && (
              <>
                <div hidden={!choosing}>
                  <SettlementChoice
                    key={request.settlement?.option || 'none'}
                    request={request}
                    isRetry={steps.isRetry}
                    onSaved={(settlement) => { setOutcome(null); update(settlement); setEditingChoice(false); }}
                    onBack={editingChoice && hasNextPanel ? () => setEditingChoice(false) : undefined}
                  />
                </div>
                <div hidden={choosing}>
                  {steps.canPay && <PaymentPanel request={request} isRetry={steps.isRetry} onResult={(payment) => showPayment(payment)} />}
                  {hasDeferralPanel && (
                    <DeferralPanel
                      request={request}
                      onConfirmed={(result) => {
                        update(result.settlement);
                        setOutcome(deferralOutcome(result));
                        setHistoryKey((n) => n + 1);
                      }}
                    />
                  )}
                  {hasNextPanel && <button type="button" className={`${linkButton} mt-5 min-h-11 text-sm text-indigo-600`} onClick={() => setEditingChoice(true)}>
                    <ArrowLeft aria-hidden="true" className="size-4" />Change payment choice
                  </button>}
                </div>
              </>
            )}
            {outcome && !outcome.top && outcomeAlert}
          </div>
        </div>
      </div>

      <div className="bg-white px-4 py-6 sm:px-8"><RecordsSection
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
      /></div>
    </div>
  );
}

/**
 * Settlement for one approved request. `request` needs `id`; the settlement state, installment and
 * line items are loaded from the student's own endpoint (GET /extra-hours-requests/mine/:id).
 */
export default function StudentSettlement({ request, onSettlementChange }) {
  const [state, setState] = useState({ loading: true, approved: null, error: '' });
  const [attempt, setAttempt] = useState(0);
  const documents = useSettlementDocument();

  useEffect(() => {
    let active = true;
    extraHoursApi.getApproved(request.id)
      .then((approved) => { if (active) setState({ loading: false, approved, error: '' }); })
      .catch((error) => { if (active) setState({ loading: false, approved: null, error: errorMessage(error, 'Your payment options could not be loaded.') }); });
    return () => { active = false; };
  }, [request.id, attempt]);

  return (
    <section aria-label="Settle this request" className="space-y-6">
      {state.loading && <p role="status" className="text-gray-600">Loading your payment options…</p>}
      {state.error && (
        <div role="alert" className="space-y-3">
          <p className="text-red-700">{state.error}</p>
          <Button variant="secondary" onClick={() => { setState({ loading: true, approved: null, error: '' }); setAttempt((n) => n + 1); }}>Try again</Button>
        </div>
      )}
      {state.approved && <Settlement approved={state.approved} onSettlementChange={onSettlementChange} documents={documents} />}
      <SettlementDocumentDialog
        state={documents.state}
        onClose={documents.close}
        onDownload={documents.download}
        downloading={documents.downloading}
        downloadError={documents.downloadError}
      />
    </section>
  );
}

/** This request's payment records with documents (kept as a named export for existing pages). */
export function SettlementHistory({ request }) {
  const documents = useSettlementDocument();
  return (
    <>
      <RecordsSection
        id={`records-${request.id}`}
        title="Payments and charges for this request"
        description="Every attempt is kept, including declined and cancelled card payments."
        load={() => extraHoursApi.financialHistory(request.id)}
        refreshKey={request.settlement?.status}
        documents={documents}
        emptyText="No payments or charges for this request yet."
      />
      <SettlementDocumentDialog
        state={documents.state}
        onClose={documents.close}
        onDownload={documents.download}
        downloading={documents.downloading}
        downloadError={documents.downloadError}
      />
    </>
  );
}

/** R97: every payment attempt and deferred charge of the logged-in student, across requests. */
export function AllSettlementRecords() {
  const documents = useSettlementDocument();
  return (
    <>
      <RecordsSection
        id="all-records-title"
        title="Payment and deferred-charge history"
        description="Every payment attempt and installment charge across your extra-hours requests, with its settlement option and status."
        load={() => extraHoursApi.allFinancialHistory()}
        showRequest
        documents={documents}
        emptyText="No payments or deferred charges yet."
      />
      <SettlementDocumentDialog
        state={documents.state}
        onClose={documents.close}
        onDownload={documents.download}
        downloading={documents.downloading}
        downloadError={documents.downloadError}
      />
    </>
  );
}
