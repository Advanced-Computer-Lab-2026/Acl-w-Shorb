import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { TriangleAlert } from 'lucide-react';
import { userApi } from '../../api/userApi';
import { SLOT_CHANGE_STATUS } from '../../constants/slotChanges';
import { BLOCKING_STEP_LABELS, WORKFLOW_STATUS_LABELS, labelFor } from '../../constants/student';
import { BLOCKING_STEPS, COORDINATOR_STEPS, PAYMENT_STEPS, WORKFLOW_STATUS } from '../../constants/workflow';
import useAuth from '../../context/useAuth';
import useAcademicTerms from '../../hooks/useAcademicTerms';
import { useCameFrom } from '../../hooks/useBackLink';
import AdminStamp from '../../pages/admin/AdminStamp';
import { canWorkInAdvising } from '../../utils/advising';
import errorMessage from '../../utils/errorMessage';
import CaseFiles from '../dashboard/CaseFiles';
import CurrentTermPanel from '../dashboard/CurrentTermPanel';
import '../../pages/RecordView.css';
import '../../pages/admin/AdminDashboardPage.css';

const CASE_FILES = [
  {
    key: 'prepare',
    label: 'Prepare schedules',
    matches: ({ blockingStep }) => blockingStep === BLOCKING_STEPS.BUILD_DRAFT,
  },
  {
    key: 'changes',
    label: 'Review changes',
    matches: ({ blockingStep }) => blockingStep === BLOCKING_STEPS.SLOT_CHANGE_DECISION,
  },
  {
    key: 'issues',
    label: 'Resolve issues',
    matches: ({ blockingStep }) => COORDINATOR_STEPS.includes(blockingStep) || PAYMENT_STEPS.includes(blockingStep),
  },
  {
    key: 'finalize',
    label: 'Finalize schedules',
    matches: ({ workflowStatus, blockingStep }) => workflowStatus === WORKFLOW_STATUS.READY_TO_PROCESS
      || blockingStep === BLOCKING_STEPS.STUDENT_REVIEW,
  },
];

function AssignedStudentRow({ student, file }) {
  const studentPath = `/students/${student.id}`;
  const slotChangeQuery = new URLSearchParams({ student: student.id, status: SLOT_CHANGE_STATUS.PENDING });
  const reviewingSlotChange = file.key === 'changes';
  const cameFrom = useCameFrom('Back to the dashboard');

  return (
    <li className="case-row">
      <div>
        <Link to={studentPath} state={cameFrom} className="case-student">{student.fullName}</Link>
        <span className="record-muted">{student.studentId}</span>
      </div>
      <div className="md:ml-4">
        <p>{labelFor(WORKFLOW_STATUS_LABELS, student.workflowStatus)}</p>
        {student.blockingStep && <span className="record-muted">{labelFor(BLOCKING_STEP_LABELS, student.blockingStep)}</span>}
      </div>
      <Link
        className="record-action"
        to={reviewingSlotChange ? `/slot-change-requests?${slotChangeQuery}` : `${studentPath}/schedule`}
        state={cameFrom}
        aria-label={`${reviewingSlotChange ? 'Review slot changes' : 'Open schedule'} for ${student.fullName}`}
      >
        {reviewingSlotChange ? 'Review changes' : 'Open schedule'}
      </Link>
    </li>
  );
}

function AssignedStudents({ advisorId }) {
  const [result, setResult] = useState(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    userApi.fetchStudents({ advisor: advisorId }, { signal: controller.signal })
      .then(({ data }) => {
        if (!controller.signal.aborted) setResult({ students: data });
      })
      .catch((error) => {
        if (!controller.signal.aborted) setResult({ error: errorMessage(error, 'Could not load your assigned students.') });
      });
    return () => controller.abort();
  }, [advisorId, attempt]);

  const students = result?.students ?? [];
  const files = CASE_FILES.map((file) => ({ ...file, records: [] }));
  for (const student of students) {
    if (student.workflowStatus === WORKFLOW_STATUS.PROCESSED) continue;
    files.find((file) => file.matches(student))?.records.push(student);
  }

  return (
    <section className="case-attention" aria-labelledby="advisor-attention-title">
      <header className="offering-status-header">
        <h2 className="record-heading" id="advisor-attention-title">Students requiring your attention</h2>
        <Link className="record-action" to={`/students?advisor=${encodeURIComponent(advisorId)}`}>View all assigned students</Link>
      </header>
      {!result ? <p className="record-muted" role="status">Loading your assigned students…</p> : result.error ? (
        <>
          <p className="record-error" role="alert">{result.error}</p>
          <button className="record-action" type="button" onClick={() => { setResult(null); setAttempt((n) => n + 1); }}>Try again</button>
        </>
      ) : students.length === 0 ? (
        <p className="record-muted">No advising students are assigned to you.</p>
      ) : (
        <CaseFiles
          animated
          files={files}
          label="Student case files"
          emptyMessage="No students require this action."
          renderRow={(student, file) => <AssignedStudentRow key={student.id} student={student} file={file} />}
        />
      )}
    </section>
  );
}

export default function AdvisorDashboard() {
  const { user } = useAuth();
  const [warningDismissed, setWarningDismissed] = useState(false);
  const dashboardTitle = useRef(null);
  const { terms, loading, error, retry } = useAcademicTerms();
  const current = terms.find(({ isCurrent }) => isCurrent);
  const advisorId = user.id ?? user._id;

  return (
    <>
      {!canWorkInAdvising(user) && (
        <div
          className="advisor-warning-wrap"
          data-dismissed={warningDismissed}
          inert={warningDismissed || undefined}
          aria-hidden={warningDismissed || undefined}
        >
          <div className="advisor-warning-content">
            <div className="advisor-warning-card flex items-center gap-3 border border-rule bg-white px-4 py-2">
              <div role="status" className="flex min-w-0 flex-1 items-start gap-2.5 py-1.5 text-sm leading-relaxed text-ink">
                <TriangleAlert size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-[#9a6700]" />
                <div className="min-w-0">
                  <p className="font-semibold">You are not in the advising system.</p>
                  <p>You can view students and requests. A coordinator can add you to the advising system so you can take action.</p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Dismiss advising warning"
                className="min-h-11 shrink-0 rounded-sm px-2 text-sm font-semibold text-muted hover:bg-canvas hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600"
                onClick={() => {
                  setWarningDismissed(true);
                  dashboardTitle.current?.focus({ preventScroll: true });
                }}
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}
      <div className="record-view admin-dashboard">
        <h1 ref={dashboardTitle} tabIndex={-1} className="record-title">Dashboard</h1>
        <CurrentTermPanel
          term={current}
          loading={loading}
          error={error}
          retry={retry}
          heading="h2"
          advisingOnly
          deadlineAside={<AdminStamp title="Advisor" inline />}
        />
        {!loading && !error && current && (
          <AssignedStudents key={`${advisorId}-${current._id}`} advisorId={advisorId} />
        )}
      </div>
    </>
  );
}
