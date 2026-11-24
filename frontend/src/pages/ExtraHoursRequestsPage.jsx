import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { extraHoursApi } from '../api/extraHoursApi';
import ExtraHoursSummary from '../components/extra-hours/ExtraHoursSummary';
import { DecisionBadge, RequestCostSummary, RequestDetailLayout } from '../components/extra-hours/RequestDetailLayout';
import { dateTime, money } from '../constants/extraHours';
import PageShell from '../components/PageShell';
import Button from '../components/ui/Button';
import EmptyState from '../components/ui/EmptyState';
import StudentSettlement, { SettlementHistory } from '../components/extra-hours/StudentSettlement';
import { EXTRA_HOURS_SETTLEMENT_OPTION_LABELS } from '../constants/student';
import errorMessage from '../utils/errorMessage';

const approvedDate = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Cairo',
});

function formatDate(value) {
  return value ? approvedDate.format(new Date(value)) : 'Date unavailable';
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

function RequestDetail({ request: initialRequest }) {
  const [request, setRequest] = useState(initialRequest);

  return (
    <RequestDetailLayout summary={
      <RequestCostSummary totalCost={request.totalCost} currency={request.currency} requestedHours={request.requestedHours} costStatus="Approved total" settlementStatus={request.settlement?.status}>
        <div><dt className="text-gray-600">Academic term</dt><dd className="font-semibold">{request.term?.name || 'Unavailable'}</dd></div>
        <div><dt className="text-gray-600">Approved (Cairo)</dt><dd className="font-semibold">{dateTime(request.approvedAt)}</dd></div>
        {request.settlement?.option && <div><dt className="text-gray-600">Settlement option</dt><dd className="font-semibold">{EXTRA_HOURS_SETTLEMENT_OPTION_LABELS[request.settlement.option] || 'Not recorded'}</dd></div>}
      </RequestCostSummary>
    }>
      <ExtraHoursSummary request={request} compact courseHeading="Approved courses" />
      <StudentSettlement request={request} onSettlementChange={(settlement) => setRequest((current) => ({ ...current, settlement }))} />
      <SettlementHistory request={request} />
    </RequestDetailLayout>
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
      title={requestId ? 'Extra-hours request' : 'Extra hours'}
      description={requestId ? <>
        <span className="block break-all text-sm">Request ID {requestId}</span>
        {state.data && <span className="mt-3 block"><DecisionBadge status="approved" /></span>}
      </> : 'View your coordinator-approved requests and their costs.'}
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
