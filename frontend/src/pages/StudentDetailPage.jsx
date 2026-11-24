import { useEffect, useState } from 'react';
import { Link, Outlet, useLocation, useOutletContext, useParams } from 'react-router-dom';
import { ArrowUpRight, BookOpen, CalendarDays, CheckCircle2, GraduationCap, History, ListOrdered, Loader2, UserCheck, UserRound } from 'lucide-react';
import { userApi } from '../api/userApi';
import useAuth from '../context/useAuth';
import { ROLES } from '../constants/roles';
import BackLink from '../components/ui/BackLink';
import errorMessage from '../utils/errorMessage';
import AcademicHistoryPage from './AcademicHistoryPage';
import {
  ADVISING_REASON_LABELS, BLOCKING_STEP_LABELS, PENDING_REQUEST_LABELS, WORKFLOW_STATUS_LABELS, labelFor,
} from '../constants/student';
import StudentIdentityBanner from '../components/student/StudentIdentityBanner';
import StudentSchedulingPreferences from '../components/student/StudentSchedulingPreferences';
import AccountStatusToggle from '../components/AccountStatusToggle';
import AssignAdvisorModal from '../components/AssignAdvisorModal';
import AdvisingProfilePanel from '../components/advising/AdvisingProfilePanel';
import Alert from '../components/ui/Alert';
import Badge from '../components/ui/Badge';
import ScheduleActivityHistoryPage from './ScheduleActivityHistoryPage';

function label(value) {
  return value == null || value === '' ? 'Not available' : String(value).replace(/_/g, ' ');
}

export default function StudentDetailPage() {
  const { studentId } = useParams();
  return <StudentDetails key={studentId} studentId={studentId} />;
}

function StudentDetails({ studentId }) {
  const { user } = useAuth();
  const location = useLocation();
  const [result, setResult] = useState({ loading: true, student: null, error: '' });
  const [attempt, setAttempt] = useState(0);
  const [success, setSuccess] = useState('');
  const [assigning, setAssigning] = useState(false);
  const basePath = `/students/${studentId}`;
  const directorySearch = location.state?.directorySearch || '';
  const navigationState = { directorySearch };
  const isOverview = location.pathname.replace(/\/$/, '') === basePath;

  useEffect(() => {
    const controller = new AbortController();
    userApi.fetchStudentById(studentId, { signal: controller.signal })
      .then((response) => {
        if (!controller.signal.aborted) setResult({ loading: false, student: response.data, error: '' });
      })
      .catch((error) => {
        if (!controller.signal.aborted) setResult({ loading: false, student: null, error: errorMessage(error, 'Student details could not be loaded.') });
      });
    return () => controller.abort();
  }, [studentId, attempt]);

  // Re-reads the student after an action without swapping the page for the loading state.
  const refresh = async (message) => {
    try {
      const response = await userApi.fetchStudentById(studentId);
      setResult({ loading: false, student: response.data, error: '' });
    } catch {
      // Keep showing the current data; the action itself already succeeded.
    }
    setSuccess(message);
  };

  const { student, loading, error } = result;
  const canChangeAccount = user?.role === ROLES.ADMINISTRATOR;
  const canAssignAdvisor = user?.role === ROLES.COORDINATOR && student?.studentType === 'advising';
  const canViewAcademicHistory = student?.studentType === 'advising'
    && [ROLES.ADVISOR, ROLES.COORDINATOR].includes(user?.role);
    const canViewScheduleHistory = student?.studentType === 'advising'
      && [ROLES.COORDINATOR, ROLES.ADMINISTRATOR].includes(user?.role);
  const canViewSchedulingPreferences = student?.studentType === 'advising'
    && [ROLES.ADVISOR, ROLES.COORDINATOR].includes(user?.role);
  const canBuildAdvisingSchedule = student?.studentType === 'advising'
    && [ROLES.ADVISOR, ROLES.COORDINATOR].includes(user?.role);

  return (
    <div className="min-w-0 space-y-6">
      <nav aria-label="Student navigation" className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <BackLink to={`/students${directorySearch}`}>Back to students</BackLink>
        {!isOverview && <BackLink to={basePath} state={navigationState}>Back to student overview</BackLink>}
      </nav>
      {loading ? (
        <div role="status" className="flex min-h-64 items-center justify-center gap-3 text-gray-500"><Loader2 aria-hidden="true" className="h-5 w-5 animate-spin" />Loading student details…</div>
      ) : error ? (
        <div role="alert" className="rounded-xl border border-red-200 bg-white p-8">
          <h1 className="text-xl font-semibold text-gray-900">Student unavailable</h1>
          <p className="mt-2 text-sm text-red-700">{error}</p>
          <button type="button" onClick={() => { setResult({ loading: true, student: null, error: '' }); setAttempt((value) => value + 1); }} className="mt-5 rounded-lg bg-indigo-700 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600">Try again</button>
        </div>
      ) : student ? (
        <>
          <StudentIdentityBanner student={student} contextLabel="Student overview">
            {student.studentType === 'advising' && <AdvisingSummary student={student} currentUserId={user?._id} />}
          </StudentIdentityBanner>
          <Alert variant="success" icon={CheckCircle2}>{success}</Alert>
          {isOverview && (canChangeAccount || canAssignAdvisor) && (
            <section aria-labelledby="student-actions-title" className="rounded-xl border border-gray-200 bg-white p-5 sm:p-6">
              <h2 id="student-actions-title" className="text-lg font-semibold text-gray-900">{canChangeAccount ? 'Account access' : 'Assigned advisor'}</h2>
              {canChangeAccount && (
                // Req 10
                <div className="mt-3 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-wrap items-center gap-2 text-sm text-gray-600">
                    <span>Account status:</span>
                    <Badge color={student.accountStatus === 'active' ? 'green' : 'red'}>{student.accountStatus === 'active' ? 'Active' : 'Deactivated'}</Badge>
                  </div>
                  <AccountStatusToggle
                    account={{ id: student._id, fullName: student.fullName, email: student.email, accountStatus: student.accountStatus }}
                    onChanged={(status, message) => refresh(message)}
                  />
                </div>
              )}
              {canAssignAdvisor && (
                // Req 14
                <div className="mt-3 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <p className="break-words text-sm text-gray-600">
                    {student.assignedAdvisor ? <>Current advisor: <span className="font-semibold text-gray-900">{student.assignedAdvisor.fullName}</span> ({student.assignedAdvisor.email})</> : 'No advisor is assigned yet.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => { setSuccess(''); setAssigning(true); }}
                    className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
                  >
                    <UserCheck aria-hidden="true" className="h-4 w-4" />{student.assignedAdvisor ? 'Reassign advisor' : 'Assign advisor'}
                  </button>
                </div>
              )}
            </section>
          )}
          {canAssignAdvisor && assigning && (
            <AssignAdvisorModal
              open
              student={student}
              onClose={() => setAssigning(false)}
              onAssigned={(message) => { setAssigning(false); refresh(`${message}.`); }}
            />
          )}
          <Outlet context={{ student, basePath, navigationState, canViewAcademicHistory, canViewScheduleHistory, canViewSchedulingPreferences, canBuildAdvisingSchedule, refreshStudent: refresh }} />
        </>
      ) : <p role="status">Student not found.</p>}
    </div>
  );
}

// Req 53: the advising details an Advisor opens a student for, visible on every student page.
function AdvisingSummary({ student, currentUserId }) {
  const advisor = student.assignedAdvisor;
  const isMe = advisor && currentUserId && String(advisor._id) === String(currentUserId);
  const reasons = (student.advisingReasons || []).map((r) => labelFor(ADVISING_REASON_LABELS, r));
  const pending = (student.workflow?.pendingRequestTypes || []).map((p) => labelFor(PENDING_REQUEST_LABELS, p));
  const items = [
    ['Advisor', advisor ? `${advisor.fullName}${isMe ? ' (you)' : ''}` : 'Unassigned'],
    ['Workflow status', student.calculatedStatus ? labelFor(WORKFLOW_STATUS_LABELS, student.calculatedStatus) : 'No schedule yet'],
    ['Blocking step', student.calculatedBlockingStep ? labelFor(BLOCKING_STEP_LABELS, student.calculatedBlockingStep) : 'None'],
    ['Advising reasons', reasons.join(', ') || 'None recorded'],
    ['Pending requests', pending.join(', ') || 'None'],
  ];
  return (
    <dl aria-label="Advising summary" className="grid gap-px border-t border-white/15 bg-white/10 sm:grid-cols-2 lg:grid-cols-5">
      {items.map(([name, value]) => (
        <div key={name} className="bg-indigo-900 px-6 py-4 sm:px-8 lg:px-6">
          <dt className="text-xs font-semibold uppercase tracking-wider text-indigo-300">{name}</dt>
          <dd className="mt-1 break-words text-sm font-medium text-white">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function StudentOverviewPage() {
  const { user } = useAuth();
  const {
    student, basePath, navigationState, canViewAcademicHistory, canViewScheduleHistory, canViewSchedulingPreferences,
  } = useOutletContext();
  const canViewSlotChanges = student.studentType === 'advising' && (user.role === ROLES.COORDINATOR || (user.role === ROLES.ADVISOR && String(student.assignedAdvisor?._id || student.assignedAdvisor) === String(user._id)));
  // Req 103: the advisor's way into a graduation plan for this advising student.
  // Advisors removed from the advising system cannot create plans (the server refuses with 403).
  const canPlanGraduation = canViewAcademicHistory && user?.role === ROLES.ADVISOR && Boolean(user?.advising?.isMember);
  const pages = [
    { path: 'profile', title: 'View profile', description: student.studentType === 'advising' ? 'Credit-hour allowance, schedule status and bachelor-project eligibility' : 'Academic information, advisor and workflow status', icon: UserRound },
    { path: 'schedule', title: 'View schedule', description: 'Weekly timetable and available schedule versions', icon: CalendarDays },
    ...(canViewAcademicHistory ? [{ path: 'academic-history', title: 'View academic history', description: 'Course results, current courses and remaining courses', icon: BookOpen }] : []),
    ...(canViewScheduleHistory ? [{ path: 'schedule-history', title: 'View schedule history', description: 'Processing and reopening actions for this student', icon: History }] : []),
    ...(canViewSchedulingPreferences ? [{ path: 'scheduling-preferences', title: 'View scheduling preferences', description: 'Latest submission, priority order and student notes', icon: ListOrdered }] : []),
    ...(canPlanGraduation ? [{ to: `/advisor/graduation-plans/new/${basePath.split('/').pop()}`, title: 'Graduation plan', description: 'Plan the remaining courses term by term, or request an exit exam', icon: GraduationCap }] : []),
  ];
  return (
    <section aria-labelledby="student-pages-title" className="rounded-xl border border-gray-200 bg-white p-5 sm:p-8">
      {canViewSlotChanges && <Link to={`/slot-change-requests?search=${encodeURIComponent(student.studentId)}`} className="mb-5 inline-flex rounded font-semibold text-indigo-700 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500">Find slot-change requests</Link>}
      <h2 id="student-pages-title" className="text-lg font-semibold text-gray-900">Student pages</h2>
      <p className="mt-1 text-sm text-gray-500">Choose what you would like to view for this student.</p>
      <div className="mt-6 grid gap-px overflow-hidden rounded-lg border border-gray-200 bg-gray-200 sm:grid-cols-2">
        {pages.map(({ path, to, title, description, icon: Icon }, index) => (
          <Link key={to ?? path} to={to ?? `${basePath}/${path}`} state={navigationState} className={`group relative flex min-h-48 flex-col items-center justify-center bg-white px-6 py-8 text-center transition-colors hover:bg-indigo-50 focus-visible:z-10 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-indigo-600 ${pages.length % 2 && index === pages.length - 1 ? 'sm:col-span-2' : ''}`}>
            <Icon aria-hidden="true" className="h-9 w-9 text-gray-400 transition-colors group-hover:text-indigo-600" strokeWidth={1.5} />
            <span className="mt-4 text-base font-semibold text-indigo-900">{title}</span>
            <span className="mt-2 max-w-sm text-sm text-gray-500">{description}</span>
            <ArrowUpRight aria-hidden="true" className="absolute right-5 top-5 h-4 w-4 text-gray-400 group-hover:text-indigo-600" />
          </Link>
        ))}
      </div>
    </section>
  );
}

export function StudentProfilePage() {
  const { student, basePath, navigationState } = useOutletContext();
  const groups = [
    { title: 'Academic profile', values: [
      ['Faculty', student.faculty], ['Major', student.major], ['Current semester', student.currentSemester],
      ['Academic standing', student.academicStanding], ['GPA', student.gpa], ['Completed credit hours', student.completedCreditHours],
      ['Assigned advisor', student.assignedAdvisor?.fullName || 'Unassigned'], ['Advisor email', student.assignedAdvisor?.email],
      // Req 53: why the student is in advising.
      ...(student.studentType === 'advising'
        ? [['Advising reasons', (student.advisingReasons || []).map((r) => labelFor(ADVISING_REASON_LABELS, r)).join(', ') || 'None recorded']]
        : []),
    ] },
    { title: 'Workflow and account', values: [
      ['Student type', student.studentType], ['Account status', student.accountStatus], ['Enrollment status', student.enrollmentStatus],
      ['Workflow status', student.calculatedStatus ? labelFor(WORKFLOW_STATUS_LABELS, student.calculatedStatus) : 'No schedule yet'],
      ['Blocking step', student.calculatedBlockingStep ? labelFor(BLOCKING_STEP_LABELS, student.calculatedBlockingStep) : 'None'],
      ['Last updated', student.workflow?.updatedAt ? new Date(student.workflow.updatedAt).toLocaleString() : 'No updates yet'],
    ] },
  ];
  return (
    <section aria-labelledby="profile-title" className="space-y-5">
      <h2 id="profile-title" className="text-xl font-semibold text-gray-900">Student profile</h2>
      {/* Req 59: only advising students have an advising profile (the /students pages are staff-only). */}
      {student.studentType === 'advising' && <AdvisingProfilePanel key={student._id} studentId={student._id} schedulePath={`${basePath}/schedule`} navigationState={navigationState} />}
      <div className="grid gap-6 lg:grid-cols-2">
        {groups.map(({ title, values }) => (
          <section key={title} className="overflow-hidden rounded-xl border border-gray-200 bg-white">
            <h3 className="border-b border-gray-200 px-6 py-4 font-semibold text-gray-900">{title}</h3>
            <dl className="divide-y divide-gray-100 px-6">
              {values.map(([name, value]) => (
                <div key={name} className="grid gap-1 py-4 sm:grid-cols-2 sm:gap-4">
                  <dt className="text-sm text-gray-500">{name}</dt>
                  {/* Capitalise words like "probation", but never an email address. */}
                  <dd className={`break-words text-sm font-medium text-gray-900 ${/email/i.test(name) ? '' : 'first-letter:uppercase'}`}>{label(value)}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </section>
  );
}

export function StudentAcademicHistoryPage() {
  const { student, canViewAcademicHistory } = useOutletContext();
  if (!canViewAcademicHistory) return <p role="alert" className="rounded-lg border border-gray-200 bg-white p-6 text-gray-700">You do not have access to academic history for this student.</p>;
  return <AcademicHistoryPage key={student._id} studentId={student._id} embedded />;
}

export function ScheduleActivityHistoryPageForStudent() {
  const { student, canViewScheduleHistory } = useOutletContext();
  if (!canViewScheduleHistory) return <p role="alert" className="rounded-lg border border-gray-200 bg-white p-6 text-gray-700">You do not have access to schedule activity history for this student.</p>;
  return <ScheduleActivityHistoryPage studentId={student._id} studentName={student.fullName} />;
}

export function StudentSchedulingPreferencesPage() {
  const { student, basePath, navigationState, canViewSchedulingPreferences } = useOutletContext();
  if (!canViewSchedulingPreferences) return <p role="alert" className="rounded-lg border border-gray-200 bg-white p-6 text-gray-700">You do not have access to scheduling preferences for this student.</p>;
  return (
    <div className="space-y-4">
      <Link to={`${basePath}/schedule`} state={navigationState} className="inline-flex items-center gap-2 rounded text-sm font-semibold text-indigo-700 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600">
        <CalendarDays aria-hidden="true" className="h-4 w-4" />View alongside schedule
      </Link>
      <StudentSchedulingPreferences key={student._id} studentId={student._id} />
    </div>
  );
}
