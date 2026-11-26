// Advisor home, laid out like the Coordinator dashboard: the requests the Advisor acts on or tracks, the
// assigned advising students who need attention (Req 50, 121: schedules still open before the advising
// deadline) and quick access to every Advisor page. Sections sit on the page, separated by rules (no cards).
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle, ArrowRight, BookOpen, CalendarClock, CheckCircle2, CreditCard, FilePen,
  GraduationCap, Hourglass, PenLine, RefreshCw, Send, UserRoundCheck,
} from 'lucide-react';
import { listStaffSlotChangeRequests } from '../../api/slotChangeApi';
import { extraHoursApi } from '../../api/extraHoursApi';
import { graduationPlanApi } from '../../api/graduationPlanApi';
import { userApi } from '../../api/userApi';
import { termApi } from '../../api/termApi';
import { SLOT_CHANGE_STATUS } from '../../constants/slotChanges';
import { EXTRA_HOURS_SETTLEMENT_STATUS, WORKFLOW_STATUS_LABELS, BLOCKING_STEP_LABELS, labelFor } from '../../constants/student';
import { formatDay, formatDeadline } from '../../constants/terms';
import { StatusText } from '../requests/RequestList';
import { textLinkClass } from '../ui/oxford';
import { AttentionRow, PendingGrid, QuickAccess, StageList, StudentsPanel, TermFacts } from '../dashboard/DashboardParts';
import { BLOCKING_STEPS, COORDINATOR_STEPS, DECISION_STATUS, GRADUATION_PLAN_STATUS, PAYMENT_STEPS, WORKFLOW_STATUS } from '../../constants/workflow';
import errorMessage from '../../utils/errorMessage';

const ADVISOR_STEP = BLOCKING_STEPS.BUILD_DRAFT;

const STUDENT_PREVIEW = 8;

const QUICK_LINKS = [
  { to: '/students', label: 'Advising students', hint: 'All advising students and their workflow' },
  { to: '/slot-change-requests', label: 'Slot-change requests', hint: 'Approve or reject a new slot' },
  { to: '/extra-hours', label: 'Extra-hours requests', hint: 'Requests you submitted and their payment' },
  { to: '/extra-hours/new', label: 'Request extra hours', hint: 'For one of your advising students' },
  { to: '/advisor/graduation-plans', label: 'Graduation plans', hint: 'Draft, edit and submit plans' },
  { to: '/notifications', label: 'Notifications', hint: 'Messages and reminders' },
  { to: '/profile', label: 'Profile', hint: 'Your account details' },
];

// One small request per count; a count that fails stays null and shows "—".
const COUNTERS = [
  {
    key: 'slot-changes', label: 'Slot changes', icon: CalendarClock, to: `/slot-change-requests?status=${SLOT_CHANGE_STATUS.PENDING}`,
    yours: true, load: () => listStaffSlotChangeRequests({ status: SLOT_CHANGE_STATUS.PENDING, pageSize: 1 }).then((d) => d.total ?? 0),
  },
  {
    key: 'extra-hours', label: 'Extra hours', icon: BookOpen, to: `/extra-hours?decision=${DECISION_STATUS.PENDING}`,
    load: () => extraHoursApi.list({ decision: DECISION_STATUS.PENDING, pageSize: 1 }).then((d) => d.total ?? 0),
  },
  {
    key: 'extra-hours-payment', label: 'Extra hours to pay', icon: CreditCard, to: `/extra-hours?decision=${DECISION_STATUS.APPROVED}`,
    load: () => Promise.all([EXTRA_HOURS_SETTLEMENT_STATUS.AWAITING_PAYMENT_CHOICE, EXTRA_HOURS_SETTLEMENT_STATUS.FAILED]
      .map((settlementStatus) => extraHoursApi.list({ decision: DECISION_STATUS.APPROVED, settlementStatus, pageSize: 1 }).then((d) => d.total ?? 0)))
      .then((totals) => totals.reduce((sum, n) => sum + n, 0)),
  },
  { key: 'plan-drafts', label: 'Plan drafts', icon: FilePen, to: '/advisor/graduation-plans', yours: true, plans: GRADUATION_PLAN_STATUS.DRAFT },
  { key: 'plans-submitted', label: 'Plans submitted', icon: GraduationCap, to: '/advisor/graduation-plans', plans: GRADUATION_PLAN_STATUS.SUBMITTED },
];

// What each column's status line says (the Advisor decides slot changes and finishes drafts; the rest is tracked).
const STATE_TEXT = {
  'slot-changes': ['Needs your decision', 'Nothing waiting'],
  'extra-hours': ['With the Coordinator', 'None pending'],
  'extra-hours-payment': ['Student has not paid', 'Nothing outstanding'],
  'plan-drafts': ['Finish and submit', 'No drafts'],
  'plans-submitted': ['With the Coordinator', 'None waiting'],
};

function useAdvisorCounts(refresh) {
  const [state, setState] = useState({ counts: {}, loading: true });
  useEffect(() => {
    let active = true;
    // Req 106: the plans list is not paged, so one call gives both plan counts.
    const plans = graduationPlanApi.list().then((list) => (Array.isArray(list) ? list : list?.plans || []));
    Promise.allSettled(COUNTERS.map((c) => (c.plans ? plans.then((list) => list.filter((p) => p.status === c.plans).length) : c.load())))
      .then((results) => {
        if (!active) return;
        setState({
          counts: Object.fromEntries(COUNTERS.map((c, i) => [c.key, results[i].status === 'fulfilled' ? results[i].value : null])),
          loading: false,
        });
      });
    return () => { active = false; };
  }, [refresh]);
  return state;
}

function PendingWork({ counts, loading }) {
  const yours = COUNTERS.filter((c) => c.yours).reduce((sum, c) => sum + (counts[c.key] || 0), 0);
  const tracked = COUNTERS.filter((c) => !c.yours).reduce((sum, c) => sum + (counts[c.key] || 0), 0);
  const items = COUNTERS.map(({ key, label, icon, to, yours: mine }) => {
    const [busyText, idleText] = STATE_TEXT[key];
    const waiting = counts[key] > 0;
    return { key, label, icon, to, count: counts[key], statusText: waiting ? busyText : idleText, highlight: waiting && mine };
  });
  return (
    <PendingGrid
      items={items}
      loading={loading}
      summary={loading ? 'Counting requests…' : `${yours > 0 ? `${yours} item${yours === 1 ? '' : 's'} need${yours === 1 ? 's' : ''} you` : 'Nothing needs you'}; ${tracked} other${tracked === 1 ? ' is' : 's are'} waiting on someone else.`}
    />
  );
}

const plural = (n, one, many) => (n === 1 ? one : many);
const lastUpdate = (iso) => (iso ? formatDay(iso) : '—');

function StudentsSection({ advisorId, term, students, loading, error, onRetry }) {
  const mine = `/students?advisor=${encodeURIComponent(advisorId)}`;
  const summary = useMemo(() => {
    const by = (test) => students.filter(test).length;
    const byStatus = {};
    students.forEach((s) => { byStatus[s.workflowStatus || WORKFLOW_STATUS.NOT_STARTED] = (byStatus[s.workflowStatus || WORKFLOW_STATUS.NOT_STARTED] || 0) + 1; });
    return {
      open: by((s) => s.workflowStatus !== WORKFLOW_STATUS.PROCESSED),
      onYou: by((s) => s.blockingStep === ADVISOR_STEP),
      studentReview: by((s) => s.blockingStep === BLOCKING_STEPS.STUDENT_REVIEW),
      coordinator: by((s) => COORDINATOR_STEPS.includes(s.blockingStep)),
      payment: by((s) => PAYMENT_STEPS.includes(s.blockingStep)),
      ready: by((s) => s.workflowStatus === WORKFLOW_STATUS.READY_TO_PROCESS),
      byStatus: Object.entries(byStatus).sort((a, b) => b[1] - a[1]),
    };
  }, [students]);

  // Students the Advisor must act on first, then the most recently updated.
  const preview = useMemo(() => [...students]
    .sort((a, b) => (b.blockingStep === ADVISOR_STEP) - (a.blockingStep === ADVISOR_STEP)
      || new Date(b.lastUpdate || 0) - new Date(a.lastUpdate || 0))
    .slice(0, STUDENT_PREVIEW), [students]);

  const nothing = !summary.onYou && !summary.studentReview && !summary.coordinator && !summary.payment && !summary.ready;

  return (
    <StudentsPanel
      className="min-w-0"
      link={<Link to={mine} className={textLinkClass}>All my assigned students</Link>}
      loading={loading} error={error} onRetry={onRetry}
    >
      {students.length === 0 && (
        <div className="py-5 text-sm text-muted">
          <p>No advising students are assigned to you yet. The Coordinator assigns them (Req 14).</p>
          <Link to="/students" className={textLinkClass}>Browse all advising students</Link>
        </div>
      )}

      {students.length > 0 && (
        <>
          {/* Req 121: assigned schedules still open before the advising deadline. */}
          <p className={`flex items-start gap-2 py-3 text-sm ${summary.open && term?.advisingOpen ? 'text-ink' : 'text-muted'}`}>
            {summary.open > 0 && term?.advisingOpen && <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />}
            <span>
              <b className="tabular-nums">{summary.open}</b> of your <b className="tabular-nums">{students.length}</b> assigned schedules
              {summary.open === 1 ? ' is' : ' are'} still open
              {term?.advisingClosesAt ? (term.advisingOpen ? `; advising closes ${formatDeadline(term.advisingClosesAt)}.` : `; advising closed ${formatDay(term.advisingClosesAt)}.`) : '.'}
            </span>
          </p>

          {nothing ? (
            <p className="flex items-center gap-2 border-t border-rule py-4 text-sm text-green-800">
              <CheckCircle2 className="h-5 w-5" aria-hidden="true" /> None of your students is blocked right now.
            </p>
          ) : (
            <ul className="divide-y divide-rule border-y border-rule">
              <AttentionRow to={`${mine}&blockingStep=${ADVISOR_STEP}`} icon={PenLine} count={summary.onYou} tone="text-indigo-600"
                text={`${plural(summary.onYou, 'student needs', 'students need')} you to build or finish a draft`} />
              <AttentionRow to={`${mine}&blockingStep=${BLOCKING_STEPS.STUDENT_REVIEW}`} icon={UserRoundCheck} count={summary.studentReview} tone="text-indigo-600"
                text={`${plural(summary.studentReview, 'draft is', 'drafts are')} waiting for the student’s review`} />
              <AttentionRow to={mine} icon={Hourglass} count={summary.coordinator} tone="text-muted"
                text={`${plural(summary.coordinator, 'student is', 'students are')} waiting for a Coordinator decision`} />
              <AttentionRow to={`${mine}&blockingStep=${BLOCKING_STEPS.STUDENT_PAYMENT_CHOICE}`} icon={CreditCard} count={summary.payment} tone="text-muted"
                text={`${plural(summary.payment, 'student has', 'students have')} extra hours to pay`} />
              <AttentionRow to={`${mine}&status=${WORKFLOW_STATUS.READY_TO_PROCESS}`} icon={Send} count={summary.ready} tone="text-amber-700"
                text={`${plural(summary.ready, 'schedule is', 'schedules are')} ready to process`} />
            </ul>
          )}

          <h3 className="mt-8 text-sm font-semibold text-ink">Your students</h3>
          <div className="relative mt-2 overflow-x-auto">
            <table className="w-full min-w-[36rem] text-left text-[15px]">
              <caption className="sr-only">Your assigned advising students, those waiting on you first</caption>
              <thead>
                <tr className="border-b-2 border-indigo-600 text-sm text-indigo-600">
                  <th scope="col" className="py-2 pr-3 font-semibold">Student</th>
                  <th scope="col" className="px-3 py-2 font-semibold">Workflow status</th>
                  <th scope="col" className="px-3 py-2 font-semibold">Blocking step</th>
                  <th scope="col" className="py-2 pl-3 font-semibold">Last update</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rule">
                {preview.map((s) => (
                  <tr key={s.id} className="relative hover:bg-white">
                    <td className="py-3 pr-3">
                      <Link to={`/students/${s.id}`} className="font-semibold text-ink after:absolute after:inset-0 after:content-[''] hover:underline hover:decoration-1 hover:underline-offset-4 focus-visible:outline-none focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-indigo-600">
                        {s.fullName}
                      </Link>
                      <span className="block text-sm tabular-nums text-muted">{s.studentId}</span>
                    </td>
                    <td className="px-3 py-3"><StatusText status={s.workflowStatus} label={labelFor(WORKFLOW_STATUS_LABELS, s.workflowStatus)} /></td>
                    <td className={`px-3 py-3 ${s.blockingStep === ADVISOR_STEP ? 'font-semibold text-indigo-600' : 'text-ink'}`}>{labelFor(BLOCKING_STEP_LABELS, s.blockingStep)}</td>
                    <td className="py-3 pl-3 tabular-nums text-muted">{lastUpdate(s.lastUpdate)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {students.length > STUDENT_PREVIEW && (
            <Link to={mine} className={textLinkClass}>All {students.length} assigned students <ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>
          )}

          <h3 className="mt-8 text-sm font-semibold text-ink">Your students by workflow stage</h3>
          <StageList items={summary.byStatus.map(([status, count]) => ({
            key: status, count, to: `${mine}&status=${encodeURIComponent(status)}`, label: labelFor(WORKFLOW_STATUS_LABELS, status),
          }))} />
        </>
      )}
    </StudentsPanel>
  );
}

/** header: title + greeting; facts: profile facts beside the term facts; aside: sections under Quick access. */
export default function AdvisorDashboard({ user, header, facts, aside }) {
  const [refresh, setRefresh] = useState(0);
  const { counts, loading: countsLoading } = useAdvisorCounts(refresh);
  const [students, setStudents] = useState([]);
  const [studentsLoading, setStudentsLoading] = useState(true);
  const [studentsError, setStudentsError] = useState(null);
  const [term, setTerm] = useState(null);

  useEffect(() => {
    let active = true;
    // Req 52: the directory's advisor filter with the Advisor's own id = "My assigned students".
    userApi.fetchStudents({ advisor: user.id })
      .then((data) => { if (active) { setStudents(data?.data || []); setStudentsError(null); } })
      .catch((err) => { if (active) setStudentsError(errorMessage(err, 'Could not load your students.')); })
      .finally(() => { if (active) setStudentsLoading(false); });
    termApi.getCurrent().then((t) => { if (active) setTerm(t); }).catch(() => {}); // the term facts are a nice-to-have
    return () => { active = false; };
  }, [user.id, refresh]);

  const reload = () => { setStudentsLoading(true); setRefresh((n) => n + 1); };
  const busy = studentsLoading || countsLoading;

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-rule pb-5">
        <div className="min-w-0 space-y-3">
          {header}
          {/* Profile facts (title, department) and the term's deadlines read as one row of facts. */}
          <div className="flex flex-wrap gap-x-10 gap-y-2">
            {facts}
            <TermFacts term={term} className="contents" />
          </div>
        </div>
        <button type="button" onClick={reload} disabled={busy} className={`${textLinkClass} disabled:opacity-50`}>
          <RefreshCw className={`h-4 w-4 ${busy ? 'motion-safe:animate-spin' : ''}`} aria-hidden="true" />Refresh
        </button>
      </header>

      <PendingWork counts={counts} loading={countsLoading} />

      <div className="grid gap-x-12 gap-y-8 lg:grid-cols-3">
        <StudentsSection advisorId={user.id} term={term} students={students} loading={studentsLoading} error={studentsError} onRetry={reload} />
        <div className="min-w-0 space-y-8">
          <QuickAccess links={QUICK_LINKS} />
          {aside}
        </div>
      </div>
    </div>
  );
}
