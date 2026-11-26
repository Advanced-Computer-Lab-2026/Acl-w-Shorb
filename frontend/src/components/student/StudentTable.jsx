// Student directory results (Req 7, 8 for Coordinators / Administrators; Req 50-53 for Advisors), in the same
// table style as the request lists. Req 50: every row shows the assigned Advisor, workflow status, blocking step
// and last update time. Req 53: the whole row opens the student's record; the current search is kept for "Back".
import { Link, useLocation } from 'react-router-dom';
import { StatusText } from '../requests/RequestList';
import { textLinkClass } from '../ui/oxford';
import { ADVISING_REASON_LABELS, BLOCKING_STEP_LABELS, PENDING_REQUEST_LABELS, WORKFLOW_STATUS_LABELS, labelFor } from '../../constants/student';

// "12 Oct 2026, 14:05": the last update needs its time, not just the day (Req 50).
const formatUpdate = (iso) => new Date(iso).toLocaleString('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
});

const th = 'px-3 py-3 text-left text-sm font-semibold text-indigo-600 first:pl-1 last:pr-1';
const td = 'px-3 py-4 align-top first:pl-1 last:pr-1';

function advisorText(student, currentUserId) {
  const advisor = student.assignedAdvisor;
  // Only advising students are assigned an Advisor (Req 14).
  if (!advisor) return <span className="text-muted">{student.studentType === 'normal' ? '—' : 'Unassigned'}</span>;
  const isMe = currentUserId && String(advisor._id) === String(currentUserId);
  return <>{advisor.fullName}{isMe && <span className="text-muted"> (you)</span>}</>;
}

export default function StudentTable({
  students, loading, error, onRetry, hasFilters = false, currentUserId, showStudentType = true,
}) {
  const { search } = useLocation();
  const state = { directorySearch: search };

  if (error) {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-x-4 border-y border-rule py-4">
        <p className="font-semibold text-maroon">{error}</p>
        {onRetry && <button type="button" onClick={onRetry} className={textLinkClass}>Try again</button>}
      </div>
    );
  }
  if (loading && !students.length) {
    return <div role="status" aria-label="Loading students" className="space-y-px border-t-2 border-indigo-600">{[0, 1, 2].map((row) => <div key={row} className="h-16 border-b border-rule bg-white/60 motion-safe:animate-pulse" />)}</div>;
  }

  return (
    <div className={`overflow-x-auto transition-opacity ${loading ? 'opacity-60' : ''}`}>
      <table aria-busy={loading} className="w-full min-w-[44rem] border-t-2 border-indigo-600 text-[15px]">
        <caption className="sr-only">Students matching your search. Open a student&apos;s name to see their record.</caption>
        <thead>
          <tr className="border-b border-[#75818a]">
            <th scope="col" className={th}>Student</th>
            <th scope="col" className={th}>Programme</th>
            <th scope="col" className={th}>Advisor</th>
            <th scope="col" className={th}>Status</th>
            <th scope="col" className={th}>Last update</th>
          </tr>
        </thead>
        <tbody>
          {!students.length ? (
            <tr className="border-b border-rule"><td colSpan={5} className={`${td} text-muted`}>{hasFilters ? 'No students match these filters.' : 'No students yet.'}</td></tr>
          ) : students.map((student) => (
            <tr key={student.id} className="relative border-b border-rule transition-colors hover:bg-white focus-within:bg-white">
              <td className={`${td} min-w-[11rem]`}>
                {/* The name link stretches over the whole row, so the row opens the record with one keyboard stop. */}
                <Link to={`/students/${student.id}`} state={state} className="font-semibold text-ink after:absolute after:inset-0 after:content-[''] hover:underline hover:decoration-1 hover:underline-offset-4 focus-visible:outline-none focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-indigo-600">
                  {student.fullName}
                </Link>
                {/* relative z-10 lifts the ID and email above the row overlay so they can be selected and copied (Req 38). */}
                <span className="relative z-10 mt-0.5 block w-fit select-text text-sm tabular-nums text-muted">{student.studentId}</span>
                {student.email && <span className="relative z-10 block max-w-[14rem] select-text truncate text-sm text-muted" title={student.email}>{student.email}</span>}
              </td>
              <td className={`${td} whitespace-nowrap text-ink`}>
                {labelFor({ UNDECLARED: 'Undeclared' }, student.major)} · Semester {student.currentSemester ?? '—'}
                {showStudentType && <span className="mt-0.5 block text-sm capitalize text-muted">{student.studentType}</span>}
                {/* Req 52: the advising reasons the "Advising reason" filter matches on, as plain text. */}
                {student.advisingReasons?.length > 0 && (
                  <span className="mt-0.5 block whitespace-normal text-sm text-muted">{student.advisingReasons.map((reason) => labelFor(ADVISING_REASON_LABELS, reason)).join(', ')}</span>
                )}
              </td>
              <td className={`${td} min-w-[9rem] text-ink`}>{advisorText(student, currentUserId)}</td>
              <td className={`${td} min-w-[12rem]`}>
                {student.workflowStatus
                  ? <StatusText status={student.workflowStatus} label={labelFor(WORKFLOW_STATUS_LABELS, student.workflowStatus)} />
                  : <span className="text-muted">No schedule yet</span>}
                <span className="mt-0.5 block text-sm text-muted">
                  {student.blockingStep ? `Waiting on: ${labelFor(BLOCKING_STEP_LABELS, student.blockingStep).toLowerCase()}` : 'Nothing blocking'}
                </span>
                {/* Req 52: the open request types, so the "Pending request" filter's result is visible on the row. */}
                {student.pendingRequestTypes?.length > 0 && (
                  <span className="mt-0.5 block text-sm text-ink">Pending: {student.pendingRequestTypes.map((type) => labelFor(PENDING_REQUEST_LABELS, type).toLowerCase()).join(', ')}</span>
                )}
              </td>
              <td className={`${td} whitespace-nowrap tabular-nums text-ink`}>
                {student.lastUpdate ? <time dateTime={student.lastUpdate}>{formatUpdate(student.lastUpdate)}</time> : <span className="text-muted">No updates yet</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
