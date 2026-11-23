// Advising student's settlement of an approved extra-hours request, shown on the shared request page
// (/extra-hours/:id): choose (R90), pay by wallet or card through Stripe (R91, R93), add to the next
// installment (R92), documents (R94) and this request's payment records. The server decides what is still
// possible (settlement.actionable, from GET /extra-hours-requests/mine/:id).
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CreditCard, Eye, RefreshCw, XCircle } from 'lucide-react';
import { extraHoursApi } from '../../api/extraHoursApi';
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
    <div className="space-y-6">
      {checking && <Alert variant="notice" icon={RefreshCw}>Checking your card payment with Stripe…</Alert>}
      {outcome?.top && outcomeAlert}
      {showBanner && banner && !outcome?.top && (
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

      {steps.canChoose && (
        <SettlementChoice
          key={request.settlement?.option || 'none'}
          request={request}
          isRetry={steps.isRetry}
          onSaved={(settlement) => { setOutcome(null); update(settlement); }}
        />
      )}
      {steps.canPay && <PaymentPanel request={request} isRetry={steps.isRetry} onResult={(payment) => showPayment(payment)} />}
      {steps.canDefer && request.installment && (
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
    <section aria-label="Settle this request" className="space-y-6 border-t border-gray-200 pt-6">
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
