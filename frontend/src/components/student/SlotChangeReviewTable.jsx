import TableLoading from '../ui/TableLoading';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, ChevronRight, RefreshCw, RotateCcw, SearchX } from 'lucide-react';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import EmptyState from '../ui/EmptyState';
import { COMPONENT_LABELS, labelFor } from '../../constants/student';
import { SLOT_CHANGE_STATUS_COLORS, SLOT_CHANGE_STATUS_LABELS } from '../../constants/slotChanges';
import { formatReviewDate } from '../../utils/slotChangeReview';

const th = 'px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider';
const initials = (name = '') => name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0].toUpperCase()).join('');

export default function SlotChangeReviewTable(props) {
  return <TableLoading loading={Boolean(props.list.loading && !props.list.requests.length && !props.list.error && !props.list.dateError)} initialHeight={400}><SlotChangeReviewTableContents {...props} /></TableLoading>;
}

function SlotChangeReviewTableContents({ list, listSearch, hasFilters }) {
  const navigate = useNavigate();
  const navigationState = { listSearch };
  const path = (request) => `/slot-change-requests/${request.id}`;
  if (list.dateError) return null;
  if (list.error) return (
    <div role="alert" className="flex flex-col gap-4 rounded-xl border border-red-200 bg-red-50 p-4 text-red-700 sm:flex-row sm:items-center">
      <div className="flex flex-1 items-start gap-2"><AlertCircle aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0" /><p className="text-sm">{list.error}</p></div>
      <Button variant="secondary" icon={RefreshCw} onClick={list.refresh}>Try again</Button>
    </div>
  );
  if (!list.requests.length) return <EmptyState icon={SearchX} title={hasFilters ? 'No requests match your search' : 'No slot-change requests yet'} description={hasFilters ? 'Check the student ID, name or course code, or remove some filters.' : 'Requests will appear here when advising students submit them.'} action={hasFilters ? <Button variant="secondary" icon={RotateCcw} onClick={list.reset}>Reset all filters</Button> : null} />;
  return (
    <div className={`relative overflow-x-auto rounded-xl border border-gray-200 bg-white transition-opacity ${list.loading ? 'opacity-60' : ''}`}>
      <table aria-busy={list.loading} className="min-w-full divide-y divide-gray-200">
        <caption className="sr-only">Slot-change requests matching your search. Select a row or student name to open request details.</caption>
        <thead className="bg-indigo-900 text-white"><tr>
          <th scope="col" className={th}>Student</th><th scope="col" className={th}>Course / component</th><th scope="col" className={th}>Status</th><th scope="col" className={`${th} hidden lg:table-cell`}>Submitted (UTC)</th><th scope="col" className="w-10 px-2"><span className="sr-only">Open request</span></th>
        </tr></thead>
        <tbody className="divide-y divide-gray-100">{list.requests.map((request) => (
          <tr key={request.id} onClick={(event) => {
            if (event.target.closest('a, [data-copyable]') || event.ctrlKey || event.metaKey || event.shiftKey || window.getSelection()?.toString()) return;
            navigate(path(request), { state: navigationState });
          }} className="group cursor-pointer align-top transition-colors hover:bg-indigo-50/60">
            <td className="min-w-[16rem] px-4 py-4"><div className="flex items-start gap-3">
              <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-sm font-semibold text-indigo-700">{initials(request.student.fullName)}</span>
              <div className="min-w-0"><Link to={path(request)} state={navigationState} className="rounded text-sm font-semibold text-gray-900 hover:text-indigo-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500">{request.student.fullName}<span className="sr-only">: view {request.course.code} {labelFor(COMPONENT_LABELS, request.componentType)} request</span></Link><p data-copyable className="mt-1 text-xs text-gray-500">{request.student.studentId}</p><p className="mt-1 text-xs text-gray-500 lg:hidden">{formatReviewDate(request.createdAt)} UTC</p></div>
            </div></td>
            <td className="min-w-[10rem] px-4 py-4"><p className="text-sm font-medium text-gray-900">{request.course.code}</p><p className="mt-1 text-xs text-gray-500">{labelFor(COMPONENT_LABELS, request.componentType)}</p></td>
            <td className="px-4 py-4"><Badge color={SLOT_CHANGE_STATUS_COLORS[request.status]}>{labelFor(SLOT_CHANGE_STATUS_LABELS, request.status)}</Badge></td>
            <td className="hidden whitespace-nowrap px-4 py-4 text-sm tabular-nums text-gray-500 lg:table-cell">{request.createdAt ? <time dateTime={request.createdAt}>{formatReviewDate(request.createdAt)}</time> : 'Not recorded'}</td>
            <td className="px-2 py-4 text-gray-300 group-hover:text-indigo-600"><ChevronRight aria-hidden="true" className="h-5 w-5" /></td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}
