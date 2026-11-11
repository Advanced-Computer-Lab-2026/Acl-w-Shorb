import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { extraHoursApi } from '../api/extraHoursApi';
import PageShell from '../components/PageShell';
import Button from '../components/ui/Button';
import EmptyState from '../components/ui/EmptyState';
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

function RequestDetail({ request }) {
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
      <p className="break-all text-sm text-gray-500">Request reference: {request.id}</p>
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
