// Student directory results (Req 7, 8 for Coordinators / Administrators; Req 50-53 for Advisors), in the same
// table card as the course offerings and the catalogue (DataCard.css). Kept short: each row has only what R6 / R50
// ask for (name, ID, email, programme, type, Advisor, workflow status, blocking step, last update); advising reasons
// and pending requests are on the student's page. Req 53: the whole row opens the record; the search is kept for "Back".
import { Link, useLocation } from 'react-router-dom';
import { StatusText } from '../requests/RequestList';
import { textLinkClass } from '../ui/oxford';
import { BLOCKING_STEP_LABELS, WORKFLOW_STATUS_LABELS, labelFor } from '../../constants/student';
import '../ui/RecordTable.css';
import '../ui/DataCard.css';

// "Updated 12 Oct, 14:05": the last update needs its time, not just the day (R6, R50). The year only when it isn't this one.
function formatUpdate(iso) {
  const date = new Date(iso);
  return date.toLocaleString('en-GB', {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
    ...(date.getFullYear() !== new Date().getFullYear() && { year: 'numeric' }),
  });
}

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
    return (
      <div role="status" aria-label="Loading students" className="data-card space-y-px">
        {[0, 1, 2].map((row) => <div key={row} className="h-16 border-b border-rule bg-gray-50 motion-safe:animate-pulse" />)}
      </div>
    );
  }

  return (
    <div className={`data-card record-table-surface transition-opacity ${loading ? 'opacity-60' : ''}`}>
      <div className="relative overflow-x-auto" role="region" aria-label="Students" tabIndex={0}>
        <table aria-busy={loading} className="record-table min-w-[44rem]">
          <caption className="sr-only">Students matching your search. Open a student&apos;s name to see their record.</caption>
          <thead>
            <tr>
              <th scope="col">Student</th>
              <th scope="col">Programme</th>
              <th scope="col">Advisor</th>
              <th scope="col">Status</th>
            </tr>
          </thead>
          <tbody>
            {!students.length ? (
              <tr><td colSpan={4} className="text-muted">{hasFilters ? 'No students match these filters.' : 'No students yet.'}</td></tr>
            ) : students.map((student) => (
              <tr key={student.id} className="data-row-link relative">
                <td className="min-w-[11rem]">
                  {/* The name link stretches over the whole row, so the row opens the record with one keyboard stop. */}
                  <Link to={`/students/${student.id}`} state={state} className="font-semibold text-indigo-600 after:absolute after:inset-0 after:content-[''] hover:underline hover:decoration-1 hover:underline-offset-4 focus-visible:outline-none focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-indigo-600">
                    {student.fullName}
                  </Link>
                  {/* relative z-10 lifts the ID and email above the row overlay so they can be selected and copied (Req 38). */}
                  <span className="relative z-10 mt-0.5 block w-fit max-w-[26rem] select-text truncate text-sm text-muted" title={student.email || undefined}>
                    <span className="tabular-nums">{student.studentId}</span>{student.email && ` · ${student.email}`}
                  </span>
                </td>
                <td className="whitespace-nowrap text-ink">
                  {labelFor({ UNDECLARED: 'Undeclared' }, student.major)} · Semester {student.currentSemester ?? '—'}
                  {showStudentType && <span className="mt-0.5 block text-sm capitalize text-muted">{student.studentType}</span>}
                </td>
                <td className="min-w-[9rem] text-ink">{advisorText(student, currentUserId)}</td>
                <td className="min-w-[12rem]">
                  {student.workflowStatus
                    ? <StatusText status={student.workflowStatus} label={labelFor(WORKFLOW_STATUS_LABELS, student.workflowStatus)} />
                    : <span className="text-muted">No schedule yet</span>}
                  {/* The blocking step only when something is waiting; "nothing blocking" is the quiet default. */}
                  {student.blockingStep && (
                    <span className="mt-0.5 block text-sm text-ink">Waiting on: {labelFor(BLOCKING_STEP_LABELS, student.blockingStep).toLowerCase()}</span>
                  )}
                  {student.lastUpdate && (
                    <span className="mt-0.5 block whitespace-nowrap text-sm tabular-nums text-muted">
                      Updated <time dateTime={student.lastUpdate}>{formatUpdate(student.lastUpdate)}</time>
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
