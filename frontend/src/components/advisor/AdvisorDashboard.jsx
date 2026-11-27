// Advisor home (/advisor) in the admin dashboard style: the current term's advising window, the assigned
// students (Req 50, 52, 121), the requests the Advisor acts on or tracks, the students needing attention,
// quick access to every Advisor page, unread messages (Req 5) and the next slot.
// An Advisor removed from the advising system (Req 12) sees the same information without the actions.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';
import { ROLE_LABELS } from '../../constants/roles';
import { SLOT_CHANGE_STATUS } from '../../constants/slotChanges';
import { BLOCKING_STEP_LABELS, WORKFLOW_STATUS_LABELS, labelFor } from '../../constants/student';
import { BLOCKING_STEPS, COORDINATOR_STEPS, PAYMENT_STEPS, WORKFLOW_STATUS } from '../../constants/workflow';
import useAuth from '../../context/useAuth';
import useAcademicTerms from '../../hooks/useAcademicTerms';
import AdminStamp from '../../pages/admin/AdminStamp';
import { canWorkInAdvising } from '../../utils/advising';
import CaseFiles from '../dashboard/CaseFiles';
import CurrentTermPanel from '../dashboard/CurrentTermPanel';
import {
  AssignedStudentStatus, PendingWork, QuickAccess, StudentPreview, UnreadMessages, UpcomingSlot,
} from './AdvisorDashboardPanels';
import { useAdvisorCounts, useAssignedStudents } from './advisorDashboardData';
import '../../pages/RecordView.css';
import '../../pages/admin/AdminDashboardPage.css';
import './AdvisorDashboard.css';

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

const quickLinks = (member) => [
  { to: '/students', label: 'Advising students', hint: 'All advising students and their workflow' },
  { to: '/slot-change-requests', label: 'Slot-change requests', hint: member ? 'Approve or reject a new slot' : 'View only' },
  { to: '/extra-hours', label: 'Extra-hours requests', hint: 'Requests and their payment' },
  ...(member ? [{ to: '/extra-hours/new', label: 'Request extra hours', hint: 'For one of your advising students' }] : []),
  { to: '/advisor/graduation-plans', label: 'Graduation plans', hint: member ? 'Draft, edit and submit plans' : 'View only' },
  { to: '/notifications', label: 'Notifications', hint: 'Messages and reminders' },
];

function greeting(now = new Date()) {
  const hour = now.getHours();
  return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
}

function AssignedStudentRow({ student, file, member }) {
  const studentPath = `/students/${student.id}`;
  const slotChangeQuery = new URLSearchParams({ student: student.id, status: SLOT_CHANGE_STATUS.PENDING });
  const reviewingSlotChange = file.key === 'changes';
  // A non-member can still open the requests, but cannot decide them.
  const actionLabel = reviewingSlotChange ? (member ? 'Review changes' : 'View requests') : 'Open schedule';

  return (
    <li className="case-row">
      <div>
        <Link to={studentPath} className="case-student">{student.fullName}</Link>
        <span className="record-muted">{student.studentId}</span>
      </div>
      <div className="md:ml-4">
        <p>{labelFor(WORKFLOW_STATUS_LABELS, student.workflowStatus)}</p>
        {student.blockingStep && <span className="record-muted">{labelFor(BLOCKING_STEP_LABELS, student.blockingStep)}</span>}
      </div>
      <Link
        className="record-action"
        to={reviewingSlotChange ? `/slot-change-requests?${slotChangeQuery}` : `${studentPath}/schedule`}
        aria-label={`${actionLabel} for ${student.fullName}`}
      >
        {actionLabel}
      </Link>
    </li>
  );
}

function StudentsNeedingAttention({ students, member }) {
  const files = CASE_FILES.map((file) => ({ ...file, records: [] }));
  for (const student of students) {
    if (student.workflowStatus === WORKFLOW_STATUS.PROCESSED) continue;
    files.find((file) => file.matches(student))?.records.push(student);
  }

  return (
    <section className="case-attention" aria-labelledby="advisor-attention-title">
      <header className="offering-status-header">
        <h2 className="record-heading" id="advisor-attention-title">Students requiring your attention</h2>
      </header>
      <CaseFiles
        files={files}
        label="Student case files"
        emptyMessage="No students require this action."
        renderRow={(student, file) => <AssignedStudentRow key={student.id} student={student} file={file} member={member} />}
      />
    </section>
  );
}

export default function AdvisorDashboard() {
  const { user } = useAuth();
  const { terms, loading, error, retry } = useAcademicTerms();
  const current = terms.find(({ isCurrent }) => isCurrent);
  const advisorId = user.id ?? user._id;
  const member = canWorkInAdvising(user);
  const [refresh, setRefresh] = useState(0);
  const { counts, loading: countsLoading } = useAdvisorCounts(refresh);
  const assigned = useAssignedStudents(advisorId, refresh);
  const facts = [
    user.title && { label: 'Title', value: user.title },
    user.department && { label: 'Department', value: user.department },
  ].filter(Boolean);

  return (
    <div className="record-view admin-dashboard advisor-dashboard">
      <header className="advisor-dashboard-header">
        <div>
          <h1 className="record-title">Dashboard</h1>
          <p className="record-muted">{greeting()}, <strong>{user.fullName}</strong> · {ROLE_LABELS[user.role] || 'Advisor'}</p>
          {facts.length > 0 && (
            <dl className="advisor-facts">
              {facts.map(({ label, value }) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
            </dl>
          )}
        </div>
        <button type="button" className="record-action" onClick={() => setRefresh((n) => n + 1)} disabled={countsLoading}>
          <RefreshCw size={16} aria-hidden="true" />Refresh
        </button>
      </header>
      {!member && (
        <p className="advisor-notice" role="note">
          You are not in the advising system, so you can view students and requests but cannot build drafts, decide
          slot changes, request extra hours or edit graduation plans.
        </p>
      )}

      <CurrentTermPanel term={current} loading={loading} error={error} retry={retry} heading="h2" advisingOnly
        deadlineAside={<AdminStamp title="Advisor" inline />} />

      <div className="admin-offerings-row">
        <AssignedStudentStatus advisorId={advisorId} term={current} {...assigned} onRetry={assigned.retry} />
        <PendingWork counts={counts} loading={countsLoading} member={member} />
      </div>

      {!assigned.loading && !assigned.error && assigned.students.length > 0 && (
        <>
          <StudentsNeedingAttention students={assigned.students} member={member} />
          <StudentPreview advisorId={advisorId} students={assigned.students} />
        </>
      )}

      <div className="advisor-side-row">
        <QuickAccess links={quickLinks(member)} />
        <UnreadMessages key={`unread-${refresh}`} />
        <UpcomingSlot key={`slot-${refresh}`} />
      </div>
    </div>
  );
}
