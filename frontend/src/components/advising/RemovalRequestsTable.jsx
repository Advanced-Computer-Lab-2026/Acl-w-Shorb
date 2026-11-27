import TableLoading from '../ui/TableLoading';
// Req 65, 68: removal requests as a table; a row (or the student's name) opens the request.
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, ChevronRight, RefreshCw, RotateCcw, SearchX } from 'lucide-react';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import EmptyState from '../ui/EmptyState';
import { REMOVAL_STATUS_COLORS, REMOVAL_STATUS_LABELS } from '../../constants/mandatoryRemovals';
import { labelFor } from '../../constants/student';
import { formatCairoDateTime } from '../../utils/advising';

const th = 'px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider';

export default function RemovalRequestsTable(props) {
  return <TableLoading loading={Boolean(props.list.loading && !props.list.requests.length && !props.list.error && !props.list.dateError)} initialHeight={400}><RemovalRequestsTableContents {...props} /></TableLoading>;
}

function RemovalRequestsTableContents({ list, listSearch, hasFilters }) {
  const navigate = useNavigate();
  const state = { listSearch };
  const path = (request) => `/coordinator/mandatory-removal-requests/${request.id}`;

  if (list.dateError) return null;

  if (list.error) {
    return (
      <div role="alert" className="flex flex-col gap-4 rounded-xl border border-red-200 bg-red-50 p-4 text-red-700 sm:flex-row sm:items-center">
        <div className="flex flex-1 items-start gap-2"><AlertCircle aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0" /><p className="text-sm">{list.error}</p></div>
        <Button variant="secondary" icon={RefreshCw} onClick={list.refresh}>Try again</Button>
      </div>
    );
  }
  if (!list.requests.length) {
    return (
      <EmptyState
        icon={SearchX}
        title={hasFilters ? 'No requests match' : 'No removal requests yet'}
        description={hasFilters ? 'Check the student ID or email, course code or Advisor, or clear some filters.' : 'Advisors send requests from a student\'s schedule page when a failed or unattended course should not be mandatory.'}
        action={hasFilters ? <Button variant="secondary" icon={RotateCcw} onClick={list.reset}>Clear search and filters</Button> : null}
      />
    );
  }

  return (
    <div className={`relative overflow-x-auto rounded-xl border border-gray-200 bg-white transition-opacity ${list.loading ? 'opacity-60' : ''}`}>
      <table aria-busy={list.loading} className="min-w-full divide-y divide-gray-200">
        <caption className="sr-only">Mandatory-course removal requests, newest first. Select a row to open the request.</caption>
        <thead className="bg-indigo-900 text-white">
          <tr>
            <th scope="col" className={th}>Student</th>
            <th scope="col" className={th}>Course</th>
            <th scope="col" className={`${th} hidden md:table-cell`}>Requested by</th>
            <th scope="col" className={`${th} hidden sm:table-cell`}>Status</th>
            <th scope="col" className={`${th} hidden lg:table-cell`}>Submitted</th>
            <th scope="col" className="w-10 px-2"><span className="sr-only">Open request</span></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {list.requests.map((request) => (
            <tr
              key={request.id}
              onClick={(event) => {
                if (event.target.closest('a') || event.ctrlKey || event.metaKey || event.shiftKey || window.getSelection()?.toString()) return;
                navigate(path(request), { state });
              }}
              className="group cursor-pointer align-top transition-colors hover:bg-indigo-50/60"
            >
              <td className="min-w-[11rem] px-4 py-4">
                <Link to={path(request)} state={state} className="rounded text-sm font-semibold text-gray-900 hover:text-indigo-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500">
                  {request.student.fullName}<span className="sr-only">: open the {request.course.code} removal request</span>
                </Link>
                <p className="mt-1 text-xs tabular-nums text-gray-500">{request.student.studentId}</p>
                <div className="mt-2 space-y-1 sm:hidden">
                  <Badge color={REMOVAL_STATUS_COLORS[request.status] || 'gray'}>{labelFor(REMOVAL_STATUS_LABELS, request.status)}</Badge>
                  <p className="text-xs text-gray-500">{formatCairoDateTime(request.submittedAt)}</p>
                </div>
              </td>
              <td className="min-w-[10rem] px-4 py-4">
                <p className="text-sm font-medium text-gray-900">{request.course.code} <span className="font-normal text-gray-500">· {request.course.creditHours} h</span></p>
                <p className="mt-1 text-xs text-gray-500">{request.reasonLabel}</p>
              </td>
              <td className="hidden min-w-[12rem] px-4 py-4 md:table-cell">
                <p className="text-sm text-gray-900">{request.requestedBy?.fullName || 'Not recorded'}</p>
                <p className="mt-1 break-all text-xs text-gray-500">{request.requestedBy?.email}</p>
              </td>
              <td className="hidden px-4 py-4 sm:table-cell">
                <Badge color={REMOVAL_STATUS_COLORS[request.status] || 'gray'}>{labelFor(REMOVAL_STATUS_LABELS, request.status)}</Badge>
                <p className="mt-1 text-xs text-gray-500 lg:hidden">{formatCairoDateTime(request.submittedAt)}</p>
              </td>
              <td className="hidden whitespace-nowrap px-4 py-4 text-sm tabular-nums text-gray-500 lg:table-cell">
                <time dateTime={request.submittedAt}>{formatCairoDateTime(request.submittedAt)}</time>
              </td>
              <td className="px-2 py-4 text-gray-300 group-hover:text-indigo-600"><ChevronRight aria-hidden="true" className="h-5 w-5" /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
