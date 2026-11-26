import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { workflowDashboardApi } from '../../api/workflowDashboardApi';
import CaseFiles from '../../components/dashboard/CaseFiles';
import CurrentTermPanel from '../../components/dashboard/CurrentTermPanel';
import StatusRing from '../../components/dashboard/StatusRing';
import { COORDINATOR_REQUEST_TYPES } from '../../constants/coordinatorRequests';
import { STUDENT_TYPES } from '../../constants/student';
import { COORDINATOR_STEPS, PAYMENT_STEPS, WORKFLOW_STATUS } from '../../constants/workflow';
import useAuth from '../../context/useAuth';
import useAcademicTerms from '../../hooks/useAcademicTerms';
import { formatCairoDateTime } from '../../utils/advising';
import errorMessage from '../../utils/errorMessage';
import AdminStamp from '../admin/AdminStamp';
import '../RecordView.css';
import '../admin/AdminDashboardPage.css';
import './CoordinatorDashboardPage.css';

const STUDENT_GROUPS = [
  { type: STUDENT_TYPES.ADVISING, label: 'Advising students' },
  { type: STUDENT_TYPES.NORMAL, label: 'Normal students' },
];
const REQUEST_TYPES = {
  'slot-changes': 'slot_change',
  'mandatory-removals': 'mandatory_removal',
  'extra-hours': 'extra_hours',
  'exit-exams': 'exit_exam',
  'graduation-plans': 'graduation_plan',
};
const REQUEST_FILES = COORDINATOR_REQUEST_TYPES.map((category) => ({
  ...category,
  type: REQUEST_TYPES[category.key],
}));

function scheduleGroups(students, type) {
  const cohort = students.filter((student) => student.studentType === type);
  if (type === STUDENT_TYPES.NORMAL) {
    const assigned = cohort.filter((student) => student.hasSchedule).length;
    return [
      { label: 'Assigned', color: 'var(--record-navy)', count: assigned },
      { label: 'Not assigned', color: '#b9bfd5', count: cohort.length - assigned },
    ];
  }
  const processed = cohort.filter((student) => student.workflowStatus === WORKFLOW_STATUS.PROCESSED).length;
  const blocked = cohort.filter(({ workflowStatus, blockingStep, processingReadiness }) => workflowStatus !== WORKFLOW_STATUS.PROCESSED
    && (COORDINATOR_STEPS.includes(blockingStep) || PAYMENT_STEPS.includes(blockingStep) || processingReadiness?.ready === false)).length;
  return [
    { label: 'Processed', color: 'var(--record-navy)', count: processed },
    { label: 'In progress', color: '#b9bfd5', count: cohort.length - processed - blocked },
    { label: 'Blocked', color: '#8f2732', count: blocked },
  ];
}

function ScheduleStatus({ students }) {
  const [type, setType] = useState(STUDENT_TYPES.ADVISING);

  return (
    <section className="offering-status" aria-labelledby="schedule-status-title">
      <header className="offering-status-header">
        <h2 className="record-heading" id="schedule-status-title">Schedule status</h2>
        <Link className="record-action" to="/coordinator/pending-work">View schedule workflow</Link>
      </header>
      <div className="coordinator-schedule-toggle" role="group" aria-label="Student type">
        {STUDENT_GROUPS.map((group) => (
          <button key={group.type} type="button" aria-pressed={group.type === type} onClick={() => setType(group.type)}>
            {group.label}
          </button>
        ))}
      </div>
      <StatusRing groups={scheduleGroups(students, type)} unit="students" />
    </section>
  );
}

function pendingFiles(students) {
  const files = new Map(REQUEST_FILES.map(({ type }) => [type, []]));
  for (const student of students) {
    for (const request of student.requestsAwaitingAction || []) {
      if (['coordinator', 'advisor_or_coordinator'].includes(request.awaitingRole)) {
        files.get(request.type)?.push({ request, student });
      }
    }
  }
  for (const records of files.values()) {
    records.sort((a, b) => new Date(b.request.updatedAt || 0) - new Date(a.request.updatedAt || 0));
  }
  return files;
}

function studentCount(records) {
  return new Set(records.map(({ student }) => student.id)).size;
}

function StudentsNeedingAttention({ students }) {
  const files = pendingFiles(students);
  const allRecords = [...files.values()].flat();

  return (
    <section className="case-attention" aria-labelledby="coordinator-attention-title">
      <header className="offering-status-header">
        <div>
          <h2 className="record-heading" id="coordinator-attention-title">Students needing attention</h2>
          <p className="record-muted">{allRecords.length} pending · {studentCount(allRecords)} students</p>
        </div>
        <Link className="record-action" to="/coordinator/requests">View all requests</Link>
      </header>
      <CaseFiles
        files={REQUEST_FILES.map((file) => ({ ...file, records: files.get(file.type) }))}
        label="Request files"
        emptyMessage="No pending requests in this category."
        describe={(records) => `${records.length} pending · ${studentCount(records)} students`}
        renderRow={({ request, student }, selected) => (
          <li className="case-row" key={request.id}>
            <div>
              <Link className="case-student" to={`/students/${student.id}`}>{student.fullName}</Link>
              <span className="record-muted">{student.studentId}</span>
            </div>
            {request.updatedAt && (
              <time className="record-muted" dateTime={request.updatedAt}>
                Updated {formatCairoDateTime(request.updatedAt)}
              </time>
            )}
            <Link className="record-action" to={`${selected.oldPath}/${request.id}`} aria-label={`Review request for ${student.fullName}`}>Review</Link>
          </li>
        )}
      />
    </section>
  );
}

function CoordinatorWork({ termId }) {
  const { user } = useAuth();
  const [result, setResult] = useState(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    workflowDashboardApi.get(termId)
      .then(({ data }) => { if (active) setResult({ students: data }); })
      .catch((error) => {
        if (active) setResult({ error: errorMessage(error, 'Could not load schedule status and pending requests.') });
      });
    return () => { active = false; };
  }, [termId, attempt]);

  return (
    <>
      <div className="admin-offerings-row">
        {result?.students ? <ScheduleStatus students={result.students} /> : (
          <div className="record-status">
            {result?.error ? (
              <>
                <p className="record-error" role="alert">{result.error}</p>
                <button className="record-action" type="button" onClick={() => { setResult(null); setAttempt((count) => count + 1); }}>Try again</button>
              </>
            ) : <p className="record-muted" role="status">Loading schedule status and pending requests…</p>}
          </div>
        )}
        <section className="coordinator-identity" aria-labelledby="coordinator-identity-name">
          <h2 className="record-heading" id="coordinator-identity-name">{user.fullName}</h2>
          <p className="record-muted">Coordinator</p>
          <a href={`mailto:${user.email}`}>{user.email}</a>
          <AdminStamp title="Coordinator" />
        </section>
      </div>
      {result?.students && <StudentsNeedingAttention students={result.students} />}
    </>
  );
}

export default function CoordinatorDashboardPage() {
  const { terms, loading, error, retry } = useAcademicTerms();
  const current = terms.find(({ isCurrent }) => isCurrent);

  return (
    <div className="record-view admin-dashboard coordinator-dashboard">
      <h1 className="record-title">Dashboard</h1>
      <CurrentTermPanel term={current} loading={loading} error={error} retry={retry} heading="h2" />
      {current && !error && !loading && <CoordinatorWork key={current._id} termId={current._id} />}
    </div>
  );
}
