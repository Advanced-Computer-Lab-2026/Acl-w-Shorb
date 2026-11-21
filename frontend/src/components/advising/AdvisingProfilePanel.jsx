// Req 59: advising reason, system-calculated allowance, schedule status and bachelor-project eligibility.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, Check, Loader2, RefreshCw, X } from 'lucide-react';
import { advisingApi } from '../../api/advisingApi';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import { BLOCKING_STEP_LABELS, PENDING_REQUEST_LABELS, labelFor } from '../../constants/student';
import { allowanceSteps, formatCairoDate, formatCairoDateTime, hoursLabel } from '../../utils/advising';
import errorMessage from '../../utils/errorMessage';

const SCHEDULE_STATE_LABELS = { draft: 'Draft', ready_for_review: 'Ready for Student Review', processed: 'Processed' };
const STATUS_COLORS = { processed: 'green', pending_approval: 'amber', change_request_pending: 'amber', awaiting_payment_choice: 'amber', not_started: 'gray', reopened: 'violet' };
const linkClass = 'inline-flex items-center gap-1.5 rounded text-sm font-semibold text-indigo-700 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600';
const headingClass = 'text-sm font-semibold text-gray-900';

function Requirement({ met, children }) {
  const Icon = met ? Check : X;
  return (
    <li className="flex gap-2">
      <Icon aria-hidden="true" className={`mt-0.5 h-4 w-4 shrink-0 ${met ? 'text-green-700' : 'text-red-600'}`} />
      <span><span className="sr-only">{met ? 'Met: ' : 'Not met: '}</span>{children}</span>
    </li>
  );
}

function AllowanceLedger({ allowance }) {
  const steps = allowanceSteps(allowance);
  if (!steps.length) return <p className="mt-3 text-sm text-red-700">{allowance?.message || 'No credit-hour allowance is defined for this semester.'}</p>;
  const total = steps[steps.length - 1].hours;
  return (
    <>
      <dl className="mt-3 text-sm">
        {steps.map((step, index) => (
          <div key={step.label} className={`flex items-baseline justify-between gap-4 py-1.5 ${index ? 'text-gray-600' : 'text-gray-700'}`}>
            <dt>{step.label}</dt>
            <dd className="shrink-0 tabular-nums">{step.delta ? `+${step.delta}` : step.hours} h</dd>
          </div>
        ))}
        <div className="mt-1 flex items-baseline justify-between gap-4 border-t border-gray-200 pt-2">
          <dt className="font-semibold text-gray-900">Allowed this term</dt>
          <dd className="shrink-0 text-2xl font-semibold tabular-nums text-indigo-900">{total} h</dd>
        </div>
      </dl>
      <p className="mt-3 text-sm text-gray-600">
        {allowance.canReceiveExtraHours ? 'Extra hours can be requested on top of this.' : 'Probation students cannot receive extra hours.'}
      </p>
    </>
  );
}

export default function AdvisingProfilePanel({ studentId, schedulePath, navigationState }) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState({ loading: true, profile: null, error: '' });

  useEffect(() => {
    const controller = new AbortController();
    advisingApi.getProfile(studentId, undefined, { signal: controller.signal })
      .then((profile) => { if (!controller.signal.aborted) setResult({ loading: false, profile, error: '' }); })
      .catch((error) => { if (!controller.signal.aborted) setResult({ loading: false, profile: null, error: errorMessage(error, 'The advising profile could not be loaded.') }); });
    return () => controller.abort();
  }, [studentId, attempt]);

  const retry = () => { setResult({ loading: true, profile: null, error: '' }); setAttempt((value) => value + 1); };
  const { loading, profile, error } = result;

  if (loading) {
    return <div role="status" className="flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-6 py-8 text-sm text-gray-500"><Loader2 aria-hidden="true" className="h-5 w-5 animate-spin" />Loading advising profile…</div>;
  }
  if (error) {
    return (
      <div role="alert" className="flex flex-col gap-3 rounded-xl border border-red-200 bg-red-50 px-6 py-5 text-sm text-red-700 sm:flex-row sm:items-center sm:justify-between">
        <p>{error}</p>
        <Button variant="secondary" icon={RefreshCw} onClick={retry}>Try again</Button>
      </div>
    );
  }

  const { term, advisingReasons, creditAllowance, scheduleStatus, mandatoryCourses, bachelorProject } = profile;
  const schedule = scheduleStatus.schedule;
  const pending = (scheduleStatus.pendingRequestTypes || []).map((type) => labelFor(PENDING_REQUEST_LABELS, type));
  const failedCount = bachelorProject.failedCourses.length;
  const upTo = bachelorProject.requiredUpToSemester;

  return (
    <section aria-labelledby="advising-profile-title" className="overflow-hidden rounded-xl border border-gray-200 bg-white">
      <div className="flex flex-col gap-3 border-b border-gray-200 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 id="advising-profile-title" className="text-lg font-semibold text-gray-900">Advising profile for {term.name}</h3>
          <p className="mt-1 text-sm text-gray-500">
            Advising deadline {formatCairoDate(term.advisingDeadline)}{term.advisingOpen ? '' : ' (passed: the schedule can no longer be changed)'}
          </p>
        </div>
        <Link to={schedulePath} state={navigationState} className={linkClass}><CalendarDays aria-hidden="true" className="h-4 w-4" />Open schedule</Link>
      </div>

      <div className="border-b border-gray-200 px-6 py-4">
        <h4 className={headingClass}>Why this student is in advising</h4>
        {advisingReasons.length ? (
          <ul className="mt-2 flex flex-col gap-1.5 text-sm text-gray-700">
            {advisingReasons.map((reason) => (
              <li key={reason.code}>
                <span className="font-medium text-gray-900">{reason.label}</span>
                {reason.detail ? <span className="text-gray-600">: {reason.detail}</span> : null}
                {reason.source === 'recorded' ? <span className="text-gray-500"> (recorded on the student file)</span> : null}
              </li>
            ))}
          </ul>
        ) : <p className="mt-2 text-sm text-gray-500">No advising reason applies.</p>}
      </div>

      <div className="grid divide-y divide-gray-200 lg:grid-cols-3 lg:divide-x lg:divide-y-0">
        <div className="px-6 py-5">
          <h4 className={headingClass}>Credit-hour allowance</h4>
          <AllowanceLedger allowance={creditAllowance} />
          <p className="mt-2 text-sm text-gray-600">
            Mandatory courses: {mandatoryCourses.count ? `${mandatoryCourses.count} (${hoursLabel(mandatoryCourses.totalHours)})` : 'none'}
          </p>
        </div>

        <div className="px-6 py-5">
          <h4 className={headingClass}>Schedule status</h4>
          <div className="mt-3"><Badge color={STATUS_COLORS[scheduleStatus.status] || 'indigo'}>{scheduleStatus.label}</Badge></div>
          <dl className="mt-3 space-y-2 text-sm">
            <div><dt className="inline text-gray-500">Waiting on: </dt><dd className="inline text-gray-900">{scheduleStatus.blockingStep ? labelFor(BLOCKING_STEP_LABELS, scheduleStatus.blockingStep) : 'Nothing'}</dd></div>
            <div><dt className="inline text-gray-500">Pending requests: </dt><dd className="inline text-gray-900">{pending.join(', ') || 'None'}</dd></div>
            {schedule ? (
              <>
                <div><dt className="inline text-gray-500">Schedule: </dt><dd className="inline text-gray-900">{SCHEDULE_STATE_LABELS[schedule.state] || schedule.state}, version {schedule.revision} · {schedule.courseCount} {schedule.courseCount === 1 ? 'course' : 'courses'}</dd></div>
                {schedule.credit.allowedHours != null && <div><dt className="inline text-gray-500">Hours: </dt><dd className="inline tabular-nums text-gray-900">{schedule.credit.selectedHours} of {schedule.credit.allowedHours} used</dd></div>}
                <div><dt className="inline text-gray-500">Last change: </dt><dd className="inline text-gray-900">{formatCairoDateTime(schedule.updatedAt)}</dd></div>
              </>
            ) : <div><dt className="sr-only">Schedule</dt><dd className="text-gray-600">No schedule has been started for this term.</dd></div>}
          </dl>
          <p className="mt-3 text-xs text-gray-500">Calculated from the draft, pending requests and processing; it cannot be set by hand.</p>
        </div>

        <div className="px-6 py-5">
          <h4 className={headingClass}>Bachelor project</h4>
          <div className="mt-3">
            {bachelorProject.eligible
              ? <Badge color="green" icon={Check}>Eligible</Badge>
              : <Badge color="red" icon={X}>Not eligible</Badge>}
          </div>
          <ul className="mt-3 space-y-2 text-sm text-gray-700" aria-label="Bachelor-project requirements">
            {/* Req 59, 60 (TA): probation students are not eligible for the project. */}
            <Requirement met={!bachelorProject.onProbation}>
              {bachelorProject.onProbation ? 'On probation: probation students are not eligible' : 'Not on probation'}
            </Requirement>
            <Requirement met={bachelorProject.englishComplete}>
              All English courses, including RPW{bachelorProject.englishMissing.length ? `: missing ${bachelorProject.englishMissing.join(', ')}` : ''}
            </Requirement>
            <Requirement met={!bachelorProject.incompleteCourses.length}>
              Semester 1-{upTo} courses taken{bachelorProject.incompleteCourses.length ? `: not taken ${bachelorProject.incompleteCourses.join(', ')}` : ''}
            </Requirement>
            <Requirement met={failedCount <= bachelorProject.maxFailedCoursesAllowed}>
              {failedCount
                ? `${failedCount} failed semester 1-${upTo} ${failedCount === 1 ? 'course' : 'courses'} (${bachelorProject.failedCourses.join(', ')}); at most ${bachelorProject.maxFailedCoursesAllowed} allowed`
                : `No failed semester 1-${upTo} courses`}
            </Requirement>
          </ul>
          {bachelorProject.inSchedule && (
            <p className="mt-3 text-sm font-medium text-gray-900">
              {bachelorProject.inSchedule.courseCode} is in the schedule for {bachelorProject.inSchedule.season === 'spring' ? 'Spring' : 'Winter'}.
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
