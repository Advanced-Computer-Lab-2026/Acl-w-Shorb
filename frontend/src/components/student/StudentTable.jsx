// Student directory results (Req 7, 8 for Coordinators / Administrators; Req 50-53 for Advisors).
// Req 50: every row shows the assigned Advisor, workflow status, blocking step and last update time.
// Req 53: select a row (or its name link) to open the student's pages; the current search is kept for "Back".
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, ChevronRight, RefreshCw, RotateCcw, SearchX } from 'lucide-react';
import StatusBadge from './StatusBadge';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import EmptyState from '../ui/EmptyState';
import {
  ADVISING_REASON_LABELS, BLOCKING_STEP_LABELS, PENDING_REQUEST_LABELS, labelFor,
} from '../../constants/student';

// "12 Oct 2026, 14:05": the last update needs its time, not just the day (Req 50).
const formatUpdate = (iso) => new Date(iso).toLocaleString('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
});

const initials = (name = '') => name.replace(/^(Dr|Eng|Prof)\.?\s+/i, '').split(/\s+/).filter(Boolean)
  .slice(0, 2).map((part) => part[0].toUpperCase()).join('');

const th = 'px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider';

function AdvisorCell({ advisor, currentUserId, studentType }) {
  // Only advising students are assigned an Advisor (Req 14).
  if (!advisor && studentType === 'normal') return <span className="text-sm text-gray-400">Not applicable</span>;
  if (!advisor) return <span className="text-sm italic text-gray-400">Unassigned</span>;
  const isMe = currentUserId && String(advisor._id) === String(currentUserId);
  return (
    <div className="min-w-0">
      <p className="text-sm font-medium text-gray-900">{advisor.fullName}</p>
      {isMe && <span className="mt-1 inline-block"><Badge color="indigo">You</Badge></span>}
    </div>
  );
}

const StudentTable = ({
  students, loading, error, onRetry, onReset, hasFilters = false, currentUserId, showStudentType = true,
}) => {
  const navigate = useNavigate();
  const { search } = useLocation();
  const navigationState = { directorySearch: search };
  const open = (student) => navigate(`/students/${student.id}`, { state: navigationState });

  if (loading && students.length === 0) {
    return (
      <div role="status" className="space-y-3" aria-label="Loading students">
        {[0, 1, 2, 3].map((i) => <div key={i} className="h-16 animate-pulse rounded-xl bg-gray-100" />)}
      </div>
    );
  }

  if (error) {
    return (
      <div role="alert" className="flex flex-col gap-4 rounded-xl border border-red-200 bg-red-50 p-4 text-red-700 sm:flex-row sm:items-center">
        <div className="flex flex-1 items-start gap-2">
          <AlertCircle aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0" />
          <p className="text-sm">{error}</p>
        </div>
        <div className="flex shrink-0 gap-2">
          {onRetry && <Button variant="secondary" icon={RefreshCw} onClick={onRetry}>Try again</Button>}
          {onReset && hasFilters && <Button variant="secondary" icon={RotateCcw} onClick={onReset}>Reset all filters</Button>}
        </div>
      </div>
    );
  }

  if (!students.length) {
    return (
      <EmptyState
        icon={SearchX}
        title={hasFilters ? 'No students match your search' : 'No students yet'}
        description={hasFilters ? 'Check the student ID, name or email, or remove some filters.' : 'Students will appear here once their accounts exist.'}
        action={hasFilters && onReset ? <Button variant="secondary" icon={RotateCcw} onClick={onReset}>Reset all filters</Button> : null}
      />
    );
  }

  return (
    // relative: keeps the sr-only header text inside the scroll area, so phones never scroll the whole page.
    <div className={`relative overflow-x-auto rounded-xl border border-gray-200 bg-white transition-opacity ${loading ? 'opacity-60' : ''}`}>
      <table className="min-w-full divide-y divide-gray-200">
        <caption className="sr-only">Students matching your search. Select a row or a name to open the student&apos;s pages.</caption>
        <thead className="bg-indigo-900 text-white">
          <tr>
            <th scope="col" className={th}>Student</th>
            <th scope="col" className={th}>Programme</th>
            <th scope="col" className={th}>Advisor</th>
            <th scope="col" className={th}>Workflow</th>
            <th scope="col" className={th}>Last update</th>
            <th scope="col" className="w-10 px-2"><span className="sr-only">Open</span></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {students.map((student) => {
            const reasons = student.advisingReasons || [];
            const pending = student.pendingRequestTypes || [];
            return (
              <tr
                key={student.id}
                onClick={(event) => {
                  // The ID and email can be double-clicked to copy them without opening the student.
                  if (event.target.closest('a, [data-copyable]') || event.ctrlKey || event.metaKey || event.shiftKey || window.getSelection()?.toString()) return;
                  open(student);
                }}
                className="group cursor-pointer align-top transition-colors hover:bg-indigo-50/60"
              >
                <td className="min-w-[16rem] px-4 py-4">
                  <div className="flex items-start gap-3">
                    <div aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-sm font-semibold text-indigo-700">
                      {initials(student.fullName)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <Link to={`/students/${student.id}`} state={navigationState} className="rounded text-sm font-semibold text-indigo-900 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-indigo-600">
                        {student.fullName}
                      </Link>
                      <p data-copyable className="w-fit cursor-text select-all font-mono text-xs text-gray-700">{student.studentId}</p>
                      <p data-copyable className="max-w-[13rem] cursor-text truncate text-xs text-gray-500" title={student.email}>{student.email}</p>
                    </div>
                  </div>
                </td>
                <td className="min-w-[12rem] px-4 py-4">
                  <p className="whitespace-nowrap text-sm text-gray-900">
                    {labelFor({ UNDECLARED: 'Undeclared' }, student.major)} · Semester {student.currentSemester ?? '—'}
                  </p>
                  {showStudentType && <p className="text-xs capitalize text-gray-500">{student.studentType} student</p>}
                  {reasons.length > 0 && (
                    <div className="mt-1.5 flex max-w-xs flex-wrap gap-1" aria-label="Advising reasons">
                      {reasons.map((r) => <Badge key={r} color="violet">{labelFor(ADVISING_REASON_LABELS, r)}</Badge>)}
                    </div>
                  )}
                </td>
                <td className="min-w-[9rem] px-4 py-4">
                  <AdvisorCell advisor={student.assignedAdvisor} currentUserId={currentUserId} studentType={student.studentType} />
                </td>
                <td className="min-w-[13rem] px-4 py-4">
                  <StatusBadge status={student.workflowStatus} />
                  <p className="mt-1.5 text-xs text-gray-500">
                    <span className="font-medium text-gray-700">Blocking step:</span>{' '}
                    {student.blockingStep ? labelFor(BLOCKING_STEP_LABELS, student.blockingStep) : 'None'}
                  </p>
                  {pending.length > 0 && (
                    <p className="mt-1 text-xs text-amber-800">
                      <span className="font-medium">Pending:</span> {pending.map((p) => labelFor(PENDING_REQUEST_LABELS, p)).join(', ')}
                    </p>
                  )}
                </td>
                <td className="whitespace-nowrap px-4 py-4 text-sm text-gray-500">
                  {student.lastUpdate ? <time dateTime={student.lastUpdate}>{formatUpdate(student.lastUpdate)}</time> : 'No updates yet'}
                </td>
                <td className="px-2 py-4 text-gray-300 group-hover:text-indigo-600">
                  <ChevronRight aria-hidden="true" className="h-5 w-5" />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};

export default StudentTable;
