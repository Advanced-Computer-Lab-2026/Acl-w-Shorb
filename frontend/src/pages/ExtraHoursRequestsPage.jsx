import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { extraHoursApi } from '../api/extraHoursApi';
import PageShell from '../components/PageShell';
import Button from '../components/ui/Button';
import EmptyState from '../components/ui/EmptyState';
import {
  EXTRA_HOURS_FINANCIAL_STATUS_LABELS,
  EXTRA_HOURS_PAYMENT_METHODS,
  EXTRA_HOURS_RECORD_STATUS,
  EXTRA_HOURS_SETTLEMENT_OPTIONS,
  EXTRA_HOURS_SETTLEMENT_OPTION_LABELS,
  EXTRA_HOURS_SETTLEMENT_STATUS,
} from '../constants/student';
import errorMessage from '../utils/errorMessage';

const approvedDate = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Cairo',
});

function formatDate(value) {
  return value ? approvedDate.format(new Date(value)) : 'Date unavailable';
}

function money(value, currency) {
  return new Intl.NumberFormat('en-EG', { style: 'currency', currency }).format(value);
}

function financialStatus(value) {
  return EXTRA_HOURS_FINANCIAL_STATUS_LABELS[value] || value;
}

function SettlementHistory({ request }) {
  const [records, setRecords] = useState([]);
  const [error, setError] = useState('');
  const [document, setDocument] = useState(null);

  useEffect(() => {
    let active = true;
    extraHoursApi.financialHistory(request.id)
      .then((data) => { if (active) setRecords(data); })
      .catch((requestError) => { if (active) setError(errorMessage(requestError, 'Settlement history could not be loaded.')); });
    return () => { active = false; };
  }, [request.id, request.settlement?.status]);

  async function showDocument(record) {
    try {
      setDocument(await extraHoursApi.settlementDocument(request.id, record.id));
    } catch (requestError) {
      setError(errorMessage(requestError, 'The settlement document could not be loaded.'));
    }
  }

  async function downloadDocument(record) {
    try {
      const data = await extraHoursApi.settlementDocument(request.id, record.id, true);
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = window.document.createElement('a');
      link.href = url;
      link.download = `${data.type}-${record.reference}.json`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (requestError) {
      setError(errorMessage(requestError, 'The settlement document could not be downloaded.'));
    }
  }

  return (
    <section aria-labelledby="settlement-history-title" className="space-y-5 border-t border-gray-200 pt-8">
      <div>
        <h2 id="settlement-history-title" className="text-xl font-semibold text-gray-900">Payment and deferred-charge history</h2>
        <p className="mt-1 text-gray-600">Every attempt is kept here, including failed and cancelled gateway attempts.</p>
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {!records.length ? (
        <p className="text-sm text-gray-600">No settlement records yet.</p>
      ) : (
        <ul className="divide-y divide-gray-200 rounded-xl border border-gray-200 bg-white">
          {records.map((record) => (
            <li key={record.id} className="space-y-3 p-5">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <p className="font-semibold text-gray-900">
                    {record.kind === 'deferred_charge' ? 'Deferred charge' : 'Payment attempt'} {record.attempt ? `· Attempt ${record.attempt}` : ''}
                  </p>
                  <p className="mt-1 text-sm text-gray-600">{record.method || '—'} · {record.reference}</p>
                </div>
                <p className="font-semibold tabular-nums text-gray-900">{money(record.amount, record.currency)}</p>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-gray-600">
                <span>Status: <strong className="text-gray-900">{financialStatus(record.status)}</strong></span>
                <span>Settlement option: <strong className="text-gray-900">
                  {EXTRA_HOURS_SETTLEMENT_OPTION_LABELS[record.option] || 'Not recorded'}
                </strong></span>
                {record.transactionReference && <span>Transaction: {record.transactionReference}</span>}
              </div>
              {[EXTRA_HOURS_RECORD_STATUS.SUCCEEDED, EXTRA_HOURS_RECORD_STATUS.OUTSTANDING].includes(record.status) && (
                <div className="flex flex-wrap gap-3">
                  <Button type="button" variant="secondary" onClick={() => showDocument(record)}>View document</Button>
                  <Button type="button" variant="secondary" onClick={() => downloadDocument(record)}>Download document</Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {document && (
        <div role="dialog" aria-labelledby="settlement-document-title" className="space-y-3 rounded-xl border border-indigo-200 bg-indigo-50 p-5">
          <h3 id="settlement-document-title" className="font-semibold text-gray-900">{document.title}</h3>
          <p className="text-sm text-gray-700">Reference: {document.reference}</p>
          <p className="text-sm text-gray-700">Amount: {money(document.amount, document.currency)}</p>
          {document.paymentMethod && <p className="text-sm text-gray-700">Payment method: {document.paymentMethod}</p>}
          {document.transactionReference && <p className="text-sm text-gray-700">Transaction reference: {document.transactionReference}</p>}
          {document.installment?.label && <p className="text-sm text-gray-700">Installment: {document.installment.label}</p>}
          <Button type="button" variant="secondary" onClick={() => setDocument(null)}>Close document</Button>
        </div>
      )}
    </section>
  );
}

function RequestList({ requests }) {
  if (!requests.length) {
    return (
      <EmptyState
        title="No approved extra-hours requests"
        description="Your requests will appear here after your coordinator approves them."
      />
    );
  }

  return (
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
                  <h2 className="text-lg font-semibold text-gray-900">{request.term?.name || 'Academic term unavailable'}</h2>
                  <p className="text-gray-600">{request.requestedHours} credit hours · Approved {formatDate(request.approvedAt)}</p>
                  <p className="break-all text-sm text-gray-500">Request {request.id}</p>
                </div>
                <div className="shrink-0 space-y-2 sm:text-right">
                  <p className="font-semibold tabular-nums text-gray-900">{money(request.totalCost, request.currency)}</p>
                  <span className="font-medium text-indigo-600">View request<span className="sr-only"> {request.id}</span></span>
                </div>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function SettlementChoice({ request, onSaved }) {
  const [option, setOption] = useState(request.settlement?.option || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const awaitingChoice = request.settlement?.status === EXTRA_HOURS_SETTLEMENT_STATUS.AWAITING_PAYMENT_CHOICE;

  if (!awaitingChoice) return null;

  async function saveChoice() {
    if (!option) return;
    setSaving(true);
    setError('');
    try {
      const result = await extraHoursApi.chooseSettlement(request.id, option);
      onSaved(result.settlement);
    } catch (requestError) {
      setError(errorMessage(requestError, 'Your payment choice could not be saved. Please try again.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section aria-labelledby="settlement-choice-title" className="space-y-5 border-t border-gray-200 pt-8">
      <div>
        <h2 id="settlement-choice-title" className="text-xl font-semibold text-gray-900">Choose how to settle this request</h2>
        <p className="mt-1 max-w-2xl text-gray-600">Select what you want to do next. Payment or installment confirmation happens after this choice.</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {[
          {
            value: EXTRA_HOURS_SETTLEMENT_OPTIONS.PAY_NOW,
            title: 'Pay now',
            description: 'Continue to payment for the approved amount.',
          },
          {
            value: EXTRA_HOURS_SETTLEMENT_OPTIONS.DEFER,
            title: 'Add to next installment',
            description: 'Continue with a confirmation for your next university installment.',
          },
        ].map((choice) => (
          <label
            key={choice.value}
            className={`cursor-pointer rounded-xl border p-5 transition-colors focus-within:ring-2 focus-within:ring-indigo-500 focus-within:ring-offset-2 ${
              option === choice.value ? 'border-indigo-600 bg-indigo-50' : 'border-gray-200 bg-white hover:border-gray-300'
            }`}
          >
            <span className="flex items-start gap-3">
              <input
                type="radio"
                name="settlement-option"
                value={choice.value}
                checked={option === choice.value}
                onChange={(event) => setOption(event.target.value)}
                className="mt-1 h-4 w-4 accent-indigo-600"
              />
              <span>
                <span className="block font-semibold text-gray-900">{choice.title}</span>
                <span className="mt-1 block text-sm leading-6 text-gray-600">{choice.description}</span>
              </span>
            </span>
          </label>
        ))}
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <div className="flex flex-wrap items-center gap-4">
        <Button type="button" onClick={saveChoice} loading={saving} loadingText="Saving choice" disabled={!option}>
          Save payment choice
        </Button>
        {request.settlement?.chosenAt && !saving && <p className="text-sm text-gray-600">Your current choice is saved.</p>}
      </div>
    </section>
  );
}

function DeferredConfirmation({ request, onConfirmed }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  if (
    request.settlement?.option !== EXTRA_HOURS_SETTLEMENT_OPTIONS.DEFER
    || request.settlement?.status !== EXTRA_HOURS_SETTLEMENT_STATUS.AWAITING_PAYMENT_CHOICE
  ) return null;

  async function confirm() {
    setSaving(true);
    setError('');
    try {
      const result = await extraHoursApi.confirmDeferral(request.id);
      onConfirmed(result);
    } catch (requestError) {
      setError(errorMessage(requestError, 'The installment confirmation could not be saved.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section aria-labelledby="deferred-confirmation-title" className="space-y-4 border-t border-gray-200 pt-8">
      <div>
        <h2 id="deferred-confirmation-title" className="text-xl font-semibold text-gray-900">Confirm next installment</h2>
        <p className="mt-1 text-gray-600">Confirm that {money(request.totalCost, request.currency)} should be added to your next university installment.</p>
      </div>
      <Button type="button" onClick={confirm} loading={saving} loadingText="Saving confirmation">Confirm and add to installment</Button>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    </section>
  );
}

function PaymentActions({ request, onPaid }) {
  const [saving, setSaving] = useState('');
  const [error, setError] = useState('');
  if (
    request.settlement?.option !== EXTRA_HOURS_SETTLEMENT_OPTIONS.PAY_NOW
    || ![
      EXTRA_HOURS_SETTLEMENT_STATUS.AWAITING_PAYMENT_CHOICE,
      EXTRA_HOURS_SETTLEMENT_STATUS.FAILED,
      EXTRA_HOURS_SETTLEMENT_STATUS.CANCELLED,
    ].includes(request.settlement?.status)
  ) return null;

  async function pay(method) {
    setSaving(method);
    setError('');
    try {
      const result = await extraHoursApi.pay(request.id, method);
      onPaid(result.payment);
    } catch (requestError) {
      setError(errorMessage(requestError, 'Payment could not be completed. Please try again.'));
    } finally {
      setSaving('');
    }
  }

  return (
    <section aria-labelledby="payment-title" className="space-y-5 border-t border-gray-200 pt-8">
      <div>
        <h2 id="payment-title" className="text-xl font-semibold text-gray-900">Pay approved amount</h2>
        <p className="mt-1 max-w-2xl text-gray-600">
          {request.settlement?.status === EXTRA_HOURS_SETTLEMENT_STATUS.AWAITING_PAYMENT_CHOICE
            ? 'Choose one payment method. The approved courses activate only after payment succeeds.'
            : 'The previous gateway attempt did not complete. Try the sandbox gateway again.'}
        </p>
      </div>
      <div className="flex flex-wrap gap-3">
        {request.settlement?.status === EXTRA_HOURS_SETTLEMENT_STATUS.AWAITING_PAYMENT_CHOICE && <Button
          type="button"
          onClick={() => pay(EXTRA_HOURS_PAYMENT_METHODS.WALLET)}
          loading={saving === EXTRA_HOURS_PAYMENT_METHODS.WALLET}
          loadingText="Paying from wallet"
          disabled={Boolean(saving)}
        >
          Pay from wallet
        </Button>}
        <Button
          type="button"
          variant="secondary"
          onClick={() => pay(EXTRA_HOURS_PAYMENT_METHODS.GATEWAY)}
          loading={saving === EXTRA_HOURS_PAYMENT_METHODS.GATEWAY}
          loadingText="Opening sandbox gateway"
          disabled={Boolean(saving)}
        >
          Pay with sandbox gateway
        </Button>
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    </section>
  );
}

function RequestDetail({ request: initialRequest }) {
  const [request, setRequest] = useState(initialRequest);
  const [payment, setPayment] = useState(null);

  return (
    <div className="space-y-8">
      <dl className="grid gap-6 sm:grid-cols-2">
        <div>
          <dt className="text-gray-600">Academic term</dt>
          <dd className="mt-1 font-medium text-gray-900">{request.term?.name || 'Unavailable'}</dd>
        </div>
        <div>
          <dt className="text-gray-600">Approved by coordinator on</dt>
          <dd className="mt-1 font-medium text-gray-900">{formatDate(request.approvedAt)}</dd>
        </div>
      </dl>

      <section aria-labelledby="cost-breakdown-title" className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
        <div className="space-y-2 border-b border-gray-200 p-6">
          <h2 id="cost-breakdown-title" className="text-xl font-semibold text-gray-900">Approved courses and costs</h2>
          <p className="text-gray-600">Prices are the rates saved when this request was approved.</p>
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
                  <td className="px-4 py-5 text-right align-top tabular-nums">{money(course.pricePerHour, request.currency)}</td>
                  <td className="px-6 py-5 text-right align-top font-medium tabular-nums">{money(course.subtotal, request.currency)}</td>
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
                  <dd className="mt-1 tabular-nums">{money(course.pricePerHour, request.currency)}</dd>
                </div>
                <div className="col-span-2 flex flex-wrap justify-between gap-2">
                  <dt className="text-gray-600">Subtotal</dt>
                  <dd className="font-medium tabular-nums">{money(course.subtotal, request.currency)}</dd>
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
            <dd className="mt-1 text-xl font-semibold tabular-nums text-gray-900">{money(request.totalCost, request.currency)}</dd>
          </div>
        </dl>
      </section>
      <SettlementChoice
        request={request}
        onSaved={(settlement) => setRequest((current) => ({ ...current, settlement }))}
      />
      <DeferredConfirmation
        request={request}
        onConfirmed={(result) => setRequest((current) => ({ ...current, settlement: result.settlement }))}
      />
      <PaymentActions
        request={request}
        onPaid={(result) => {
          setPayment(result);
          setRequest((current) => ({ ...current, settlement: result }));
        }}
      />
      {payment && (
        <section role="status" className="space-y-2 border-t border-gray-200 pt-8">
          <h2 className="text-xl font-semibold text-gray-900">Payment completed</h2>
          <p className="text-gray-600">
            Your approved courses are now active. Payment reference: <span className="font-medium text-gray-900">{payment.reference}</span>.
          </p>
        </section>
      )}
      <p className="break-all text-sm text-gray-500">Request reference: {request.id}</p>
      <SettlementHistory request={request} />
    </div>
  );
}

// Req 88. Both routes use the same loader, including cancellation on navigation and retry.
function RequestsContent({ requestId }) {
  const [state, setState] = useState({ data: null, error: '', loading: true });
  const [attempt, setAttempt] = useState(0);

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
      description={requestId ? 'Review your approved courses and their itemized costs.' : 'View your coordinator-approved requests and their costs.'}
      backTo={requestId ? '/student/extra-hours' : '/student'}
      backLabel={requestId ? 'All approved requests' : 'Back to dashboard'}
    >
      {state.loading ? (
        <div role="status" className="space-y-4 rounded-2xl border border-gray-200 bg-white p-6">
          <p className="text-gray-600">Loading approved extra-hours requests…</p>
          <div aria-hidden="true" className="h-16 rounded-xl bg-gray-100 motion-safe:animate-pulse" />
          <div aria-hidden="true" className="h-16 rounded-xl bg-gray-100 motion-safe:animate-pulse" />
        </div>
      ) : state.error ? (
        <section role="alert" className="space-y-4 rounded-xl border border-red-200 bg-red-50 p-6">
          <h2 className="text-lg font-semibold text-gray-900">{requestId ? 'Request unavailable' : 'Requests could not be loaded'}</h2>
          <p className="text-red-800">{state.error}</p>
          <Button variant="secondary" onClick={retry}>Try again</Button>
        </section>
      ) : requestId ? <RequestDetail request={state.data} /> : <RequestList requests={state.data} />}
    </PageShell>
  );
}

export default function ExtraHoursRequestsPage() {
  const { requestId } = useParams();
  return <RequestsContent key={requestId || 'list'} requestId={requestId} />;
}
