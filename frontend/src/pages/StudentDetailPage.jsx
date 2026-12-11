// A student's record for staff (Req 7-10, 14, 50-53, 59): the same header as the request pages, then tabs for
// the record's parts. Each tab is its own route, so links and the browser keep the tab:
//   Overview          record sheet: advising (advisor, reasons), workflow, account
//   Profile           record sheet: academic facts + the advising profile (Req 59)
//   Schedule · Bachelor project (Req 60) · Academic history · Schedule history (what the user's role may see)
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useOutletContext, useParams } from 'react-router-dom';
import { advisingApi } from '../api/advisingApi';
import { userApi } from '../api/userApi';
import useAuth from '../context/useAuth';
import useBackLink, { useCameFrom } from '../hooks/useBackLink';
import { ROLES } from '../constants/roles';
import errorMessage from '../utils/errorMessage';
import AcademicHistoryPage from './AcademicHistoryPage';
import {
  ADVISING_REASON_LABELS, BLOCKING_STEP_LABELS, PENDING_REQUEST_LABELS, WORKFLOW_STATUS_LABELS, labelFor,
} from '../constants/student';
import AccountStatusToggle from '../components/AccountStatusToggle';
import AssignAdvisorModal from '../components/AssignAdvisorModal';
import AdvisingProfilePanel from '../components/advising/AdvisingProfilePanel';
import { Fact, Facts, RecordRow, RecordSheet, ReviewHeader, ReviewLoading, ReviewUnavailable } from '../components/requests/RequestReview';
import { secondaryButtonClass } from '../components/ui/oxford';
import ScheduleActivityHistoryPage from './ScheduleActivityHistoryPage';

// A text link that sits inside a line of text (no 44px row height, so it stays on the text's baseline).
const inlineLinkClass = 'text-sm font-semibold text-indigo-600 underline decoration-1 underline-offset-4 hover:decoration-2';
const readable = (value) => (value == null || value === '' ? 'Not available' : String(value).replace(/_/g, ' '));
const capitalised = (value) => { const text = readable(value); return text.charAt(0).toUpperCase() + text.slice(1); };

export default function StudentDetailPage() {
  const { studentId } = useParams();
  return <StudentDetails key={studentId} studentId={studentId} />;
}

function StudentRecordTabs({ tabs, navigationState }) {
  const navRef = useRef(null);
  const indicatorRef = useRef(null);
  const { pathname } = useLocation();

  useLayoutEffect(() => {
    const nav = navRef.current;
    const indicator = indicatorRef.current;
    const activeLink = nav.querySelector('[aria-current="page"]');
    if (!activeLink) {
      indicator.style.transform = 'scaleX(0)';
      return;
    }

    const positionIndicator = () => {
      indicator.style.transform = `translateX(${activeLink.offsetLeft}px) scaleX(${activeLink.offsetWidth})`;
    };

    positionIndicator();
    const observer = new ResizeObserver(positionIndicator);
    observer.observe(nav);
    nav.querySelectorAll('a').forEach((link) => observer.observe(link));
    return () => observer.disconnect();
  }, [pathname, tabs]);

  return (
    <nav ref={navRef} aria-label="Student record" className="relative -mb-2 flex gap-8 overflow-x-auto overflow-y-hidden border-b border-rule">
      {tabs.map((tab) => (
        <NavLink
          key={tab.to}
          to={tab.to}
          end={tab.end}
          state={navigationState}
          className={({ isActive }) => `shrink-0 whitespace-nowrap border-b-2 border-transparent px-1 pb-3 pt-1 text-base font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-indigo-600 ${
            isActive ? 'text-indigo-700' : 'text-muted hover:border-muted hover:text-ink'
          }`}
        >
          {tab.label}
        </NavLink>
      ))}
      <span ref={indicatorRef} aria-hidden="true" className="pointer-events-none absolute bottom-0 left-0 h-0.5 w-px origin-left bg-indigo-600 [transform:scaleX(0)] transition-transform duration-[180ms] ease-out motion-reduce:transition-none" />
    </nav>
  );
}

function StudentDetails({ studentId }) {
  const { user } = useAuth();
  const location = useLocation();
  const [result, setResult] = useState({ loading: true, student: null, error: '' });
  const [attempt, setAttempt] = useState(0);
  const [success, setSuccess] = useState('');
  const basePath = `/students/${studentId}`;
  const directorySearch = location.state?.directorySearch || '';
  // Opened from a template, a financial record, the dashboard ...: Back returns there, from every tab.
  const listLabel = user?.role === ROLES.ADVISOR ? 'Back to advising students' : 'Back to student management';
  const { backTo, backLabel, backState, back } = useBackLink(`/students${directorySearch}`, listLabel);
  const navigationState = { directorySearch, back };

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

  // Req 60: the Bachelor project tab only for an eligible advising student, or one whose project is already in the
  // draft or registered for a later term (so it can still be seen and cancelled).
  const studentType = result.student?.studentType;
  const advisesStudents = [ROLES.ADVISOR, ROLES.COORDINATOR].includes(user?.role);
  const [bachelorTab, setBachelorTab] = useState(false);
  useEffect(() => {
    if (studentType !== 'advising' || !advisesStudents) return undefined;
    const controller = new AbortController();
    advisingApi.getProfile(studentId, undefined, { signal: controller.signal })
      .then(({ bachelorProject: project }) => {
        if (!controller.signal.aborted) setBachelorTab(Boolean(project.eligible || project.inSchedule || project.registration));
      })
      .catch(() => { if (!controller.signal.aborted) setBachelorTab(false); });
    return () => controller.abort();
  }, [studentId, studentType, advisesStudents]);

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
  if (loading) return <ReviewLoading label="Loading the student…" />;
  if (error || !student) {
    return <ReviewUnavailable backTo={backTo} backLabel={backLabel} title="Student unavailable" message={error || 'Student not found.'} onRetry={() => { setResult({ loading: true, student: null, error: '' }); setAttempt((value) => value + 1); }} />;
  }

  const advising = student.studentType === 'advising';
  const staffWhoAdvise = [ROLES.ADVISOR, ROLES.COORDINATOR].includes(user?.role);
  const access = {
    canChangeAccount: user?.role === ROLES.ADMINISTRATOR,
    canAssignAdvisor: user?.role === ROLES.COORDINATOR && advising,
    canViewAcademicHistory: advising && staffWhoAdvise,
    canViewScheduleHistory: advising && [ROLES.COORDINATOR, ROLES.ADMINISTRATOR].includes(user?.role),
    canViewSchedulingPreferences: advising && staffWhoAdvise,
    canBuildAdvisingSchedule: advising && staffWhoAdvise,
  };
  const tabs = [
    { to: basePath, label: 'Overview', end: true },
    { to: `${basePath}/profile`, label: 'Profile' },
    { to: `${basePath}/schedule`, label: 'Schedule' },
    ...(access.canBuildAdvisingSchedule && bachelorTab ? [{ to: `${basePath}/bachelor-project`, label: 'Bachelor project' }] : []),
    ...(access.canViewAcademicHistory ? [{ to: `${basePath}/academic-history`, label: 'Academic history' }] : []),
    ...(access.canViewScheduleHistory ? [{ to: `${basePath}/schedule-history`, label: 'Schedule history' }] : []),
  ];
  const status = student.calculatedStatus;

  return (
    <div className="min-w-0 space-y-6">
      {/* Back to the page the record was opened from; its list keeps the search and filters: "Advising students" for an
          Advisor, "Student Management" for a Coordinator or Administrator (both live at /students). */}
      <ReviewHeader
        backTo={backTo}
        backLabel={backLabel}
        backState={backState}
        title={student.fullName}
        meta={[student.studentId, `${labelFor({ UNDECLARED: 'Undeclared' }, student.major)} · Semester ${student.currentSemester ?? '—'}`, advising ? 'Advising student' : 'Normal student']}
        status={status ? { value: status, label: labelFor(WORKFLOW_STATUS_LABELS, status) } : null}
      />

      <StudentRecordTabs tabs={tabs} navigationState={navigationState} />

      {success && <p role="status" className="font-semibold text-emerald-800">{success}</p>}
      <Outlet context={{ student, basePath, navigationState, ...access, refreshStudent: refresh, setSuccess }} />
    </div>
  );
}

// Req 53: what an Advisor opens a student for; Req 10 / 14: the account and advisor actions.
export function StudentOverviewPage() {
  const { user } = useAuth();
  const { student, canChangeAccount, canAssignAdvisor, canViewAcademicHistory, refreshStudent, setSuccess } = useOutletContext();
  const cameFrom = useCameFrom(`Back to ${student.fullName}`);
  const [assigning, setAssigning] = useState(false);
  const advising = student.studentType === 'advising';
  const advisor = student.assignedAdvisor;
  const isMe = advisor && user?._id && String(advisor._id) === String(user._id);
  const pending = student.workflow?.pendingRequestTypes || [];
  const canViewSlotChanges = advising && (user.role === ROLES.COORDINATOR || (user.role === ROLES.ADVISOR && isMe));
  const canUseAdvisingActions = canViewAcademicHistory && user?.role === ROLES.ADVISOR && Boolean(user?.advising?.isMember);
  const studentId = encodeURIComponent(student._id);

  return (
    <>
      <RecordSheet>
        {canUseAdvisingActions && (
          <RecordRow label="Actions">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
              <Link to={`/advisor/graduation-plans/new/${studentId}`} state={cameFrom} className={secondaryButtonClass}>
                Open graduation plan
              </Link>
              <Link to={`/extra-hours/new?student=${studentId}`} state={cameFrom} className={secondaryButtonClass}>
                Request extra credit hours
              </Link>
            </div>
          </RecordRow>
        )}
        {advising && (
          <RecordRow label="Advising">
            <Facts>
              <Fact label="Advisor">
                <span className="flex flex-wrap items-center gap-x-4">
                  <span className="min-w-0 [overflow-wrap:anywhere]">{advisor ? `${advisor.fullName}${isMe ? ' (you)' : ''}` : <span className="text-muted">Unassigned</span>}{advisor?.email && <span className="text-muted"> · {advisor.email}</span>}</span>
                  {canAssignAdvisor && (
                    <button type="button" onClick={() => { setSuccess(''); setAssigning(true); }} className={inlineLinkClass}>
                      {advisor ? 'Reassign' : 'Assign advisor'}
                    </button>
                  )}
                </span>
              </Fact>
              <Fact label="Reasons">{(student.advisingReasons || []).map((r) => labelFor(ADVISING_REASON_LABELS, r)).join(', ') || 'None recorded'}</Fact>
            </Facts>
          </RecordRow>
        )}
        <RecordRow label="Workflow">
          <Facts>
            <Fact label="Status">{student.calculatedStatus ? labelFor(WORKFLOW_STATUS_LABELS, student.calculatedStatus) : 'No schedule yet'}</Fact>
            <Fact label="Waiting on">{student.calculatedBlockingStep ? labelFor(BLOCKING_STEP_LABELS, student.calculatedBlockingStep) : 'Nothing'}</Fact>
            <Fact label="Pending requests">
              {pending.length ? pending.map((p) => labelFor(PENDING_REQUEST_LABELS, p)).join(', ') : 'None'}
              {canViewSlotChanges && pending.includes('slot_change') && (
                <Link to={`/slot-change-requests?search=${encodeURIComponent(student.studentId)}`} className={`${inlineLinkClass} ml-4`}>Open</Link>
              )}
            </Fact>
            <Fact label="Last update">{student.workflow?.updatedAt ? new Date(student.workflow.updatedAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'No updates yet'}</Fact>
          </Facts>
        </RecordRow>
        <RecordRow label="Account">
          <Facts>
            <Fact label="Email">{student.email}</Fact>
            <Fact label="Account">
              <span className="flex flex-wrap items-center gap-x-4 gap-y-2">
                {capitalised(student.accountStatus)}
                {/* Req 10 */}
                {canChangeAccount && (
                  <AccountStatusToggle
                    compact
                    account={{ id: student._id, fullName: student.fullName, email: student.email, accountStatus: student.accountStatus }}
                    onChanged={(next, message) => refreshStudent(message)}
                  />
                )}
              </span>
            </Fact>
            <Fact label="Enrollment">{capitalised(student.enrollmentStatus)}</Fact>
          </Facts>
        </RecordRow>
      </RecordSheet>
      {/* Req 14 */}
      {canAssignAdvisor && assigning && (
        <AssignAdvisorModal
          open
          student={student}
          onClose={() => setAssigning(false)}
          onAssigned={(message) => { setAssigning(false); refreshStudent(`${message}.`); }}
        />
      )}
    </>
  );
}

export function StudentProfilePage() {
  const { student, basePath, navigationState } = useOutletContext();
  return (
    <RecordSheet>
      <RecordRow label="Academic">
        <Facts>
          <Fact label="Faculty">{readable(student.faculty)}</Fact>
          <Fact label="Major">{labelFor({ UNDECLARED: 'Undeclared' }, student.major)}</Fact>
          <Fact label="Semester">{student.currentSemester ?? 'Not available'}</Fact>
          <Fact label="Standing">{capitalised(student.academicStanding)}</Fact>
          <Fact label="GPA"><span className="tabular-nums">{student.gpa ?? 'Not available'}</span></Fact>
          <Fact label="Completed hours"><span className="tabular-nums">{student.completedCreditHours ?? 'Not available'}</span></Fact>
        </Facts>
      </RecordRow>
      {/* Req 59: only advising students have an advising profile (the /students pages are staff-only). */}
      {student.studentType === 'advising' && <AdvisingProfilePanel key={student._id} studentId={student._id} schedulePath={`${basePath}/schedule`} navigationState={navigationState} />}
    </RecordSheet>
  );
}

const NoAccess = ({ children }) => <p role="alert" className="text-muted">{children}</p>;

export function StudentAcademicHistoryPage() {
  const { student, canViewAcademicHistory } = useOutletContext();
  if (!canViewAcademicHistory) return <NoAccess>You do not have access to academic history for this student.</NoAccess>;
  return <AcademicHistoryPage key={student._id} studentId={student._id} embedded />;
}

export function ScheduleActivityHistoryPageForStudent() {
  const { student, canViewScheduleHistory } = useOutletContext();
  if (!canViewScheduleHistory) return <NoAccess>You do not have access to schedule activity history for this student.</NoAccess>;
  return <ScheduleActivityHistoryPage studentId={student._id} studentName={student.fullName} />;
}

