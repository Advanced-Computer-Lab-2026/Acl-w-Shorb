// Req 59: advising reason, system-calculated allowance, schedule status and bachelor-project eligibility.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, X } from 'lucide-react';
import { advisingApi } from '../../api/advisingApi';
import { textLinkClass } from '../ui/oxford';
import { Fact, Facts, RecordRow } from '../requests/RequestReview';
import { allowanceSteps, formatCairoDate, formatCairoDateTime, hoursLabel } from '../../utils/advising';
import { BLOCKING_STEP_LABELS, labelFor } from '../../constants/student';
import errorMessage from '../../utils/errorMessage';

const SCHEDULE_STATE_LABELS = { draft: 'Draft', ready_for_review: 'Ready for student review', processed: 'Processed' };

function Requirement({ met, children }) {
  const Icon = met ? Check : X;
  return (
    <li className="flex gap-2">
      <Icon aria-hidden="true" className={`mt-1 h-4 w-4 shrink-0 ${met ? 'text-emerald-700' : 'text-maroon'}`} />
      <span><span className="sr-only">{met ? 'Met: ' : 'Not met: '}</span>{children}</span>
    </li>
  );
}

/** Req 59, 60: the bachelor-project requirements as a met / not met list (Profile tab and Bachelor project tab). */
export function BachelorRequirements({ bachelorProject }) {
  const upTo = bachelorProject.requiredUpToSemester;
  const failedCount = bachelorProject.failedCourses.length;
  return (
    <ul className="space-y-1.5 text-ink" aria-label="Bachelor-project requirements">
      {/* Req 59, 60 (TA): probation students are not eligible for the project. */}
      <Requirement met={!bachelorProject.onProbation}>
        {bachelorProject.onProbation ? 'On probation (probation students are not eligible)' : 'Not on probation'}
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
  );
}

function AllowanceLedger({ allowance, mandatoryCourses }) {
  const steps = allowanceSteps(allowance);
  if (!steps.length) return <p className="text-maroon">{allowance?.message || 'No credit-hour allowance is defined for this semester.'}</p>;
  const total = steps[steps.length - 1].hours;
  return (
    <div className="max-w-md">
      <dl>
        {steps.map((step) => (
          <div key={step.label} className="flex items-baseline justify-between gap-4 py-1 text-muted">
            <dt>{step.label}</dt>
            <dd className="shrink-0 tabular-nums">{step.delta ? `+${step.delta}` : step.hours} h</dd>
          </div>
        ))}
        <div className="mt-1 flex items-baseline justify-between gap-4 border-t border-rule pt-2">
          <dt className="font-semibold text-ink">Allowed this term</dt>
          <dd className="shrink-0 font-serif text-2xl font-semibold tabular-nums text-indigo-600">{total} h</dd>
        </div>
      </dl>
      <p className="mt-2 text-sm text-muted">
        {allowance.canReceiveExtraHours ? 'Additional credit hours can be requested' : 'Probation students cannot receive extra hours'}
      </p>
      <p className="text-sm text-muted">
        Mandatory courses: {mandatoryCourses.count ? `${mandatoryCourses.count} (${hoursLabel(mandatoryCourses.totalHours)})` : 'None'}
      </p>
    </div>
  );
}

// Rows for the student record's Profile sheet (see components/requests/RequestReview.jsx).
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

  if (loading) return <RecordRow label="This term"><p role="status" className="text-muted">Loading the advising profile…</p></RecordRow>;
  if (error) {
    return (
      <RecordRow label="This term">
        <p role="alert" className="flex flex-wrap items-center gap-x-4 font-semibold text-maroon">
          {error}<button type="button" onClick={retry} className={textLinkClass}>Try again</button>
        </p>
      </RecordRow>
    );
  }

  const { term, advisingReasons, creditAllowance, scheduleStatus, mandatoryCourses, bachelorProject } = profile;
  const schedule = scheduleStatus.schedule;

  return (
    <>
      <RecordRow label="This term">
        <Facts>
          <Fact label="Term">{term.name}</Fact>
          <Fact label="Advising deadline">{formatCairoDate(term.advisingDeadline)}{term.advisingOpen ? '' : <span className="text-muted"> · passed, the schedule can no longer change</span>}</Fact>
          {/* Req 59: the schedule status belongs to the advising profile (it is also on the Overview tab). */}
          <Fact label="Status">
            {scheduleStatus.label}
            {scheduleStatus.blockingStep && <span className="text-muted"> · waiting on {labelFor(BLOCKING_STEP_LABELS, scheduleStatus.blockingStep).toLowerCase()}</span>}
          </Fact>
          <Fact label="Schedule">
            {schedule ? (
              <>
                {SCHEDULE_STATE_LABELS[schedule.state] || schedule.state}, version {schedule.revision} · {schedule.courseCount} {schedule.courseCount === 1 ? 'course' : 'courses'}
                {schedule.credit.allowedHours != null && <span className="tabular-nums"> · {schedule.credit.selectedHours} of {schedule.credit.allowedHours} h</span>}
                <span className="block text-sm text-muted">Changed {formatCairoDateTime(schedule.updatedAt)}</span>
              </>
            ) : 'Not started'}
          </Fact>
        </Facts>
        <p><Link to={schedulePath} state={navigationState} className={textLinkClass}>Open schedule</Link></p>
      </RecordRow>
      <RecordRow label="Why advising">
        {advisingReasons.length ? (
          <ul className="space-y-1.5">
            {advisingReasons.map((reason) => (
              <li key={reason.code} className="text-ink">
                <span className="font-semibold">{reason.label}</span>
                {reason.detail ? <span>: {reason.detail}</span> : null}
                {reason.source === 'recorded' ? <span className="text-muted"> (recorded on the student file)</span> : null}
              </li>
            ))}
          </ul>
        ) : <p className="text-muted">No advising reason applies.</p>}
      </RecordRow>
      <RecordRow label="Credit hours">
        <AllowanceLedger allowance={creditAllowance} mandatoryCourses={mandatoryCourses} />
      </RecordRow>
      <RecordRow label="Bachelor project">
        <p className="font-semibold text-ink">
          {bachelorProject.alreadyPassed
            ? `Already passed (${bachelorProject.passedProjectCode})`
            : bachelorProject.eligible ? 'Eligible' : 'Not eligible'}
        </p>
        <BachelorRequirements bachelorProject={bachelorProject} />
        {bachelorProject.inSchedule && (
          <p className="text-ink">{bachelorProject.inSchedule.courseCode} is in the schedule for {bachelorProject.inSchedule.season === 'spring' ? 'Spring' : 'Winter'}.</p>
        )}
      </RecordRow>
    </>
  );
}
