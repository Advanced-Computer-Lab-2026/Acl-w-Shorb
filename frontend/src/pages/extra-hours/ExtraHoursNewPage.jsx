// Req 83: an Advisor asks for extra credit hours for an advising student. Eligibility first (a student who cannot get
// any more hours sees only why), then the courses; ticking courses loads the cost at once, then Request extra hours.
// Laid out like the request page it turns into (ExtraHoursDetailPage). No back link: the sidebar is the way back.
import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import useBackLink from '../../hooks/useBackLink';
import { Loader2, X } from 'lucide-react';
import { extraHoursApi } from '../../api/extraHoursApi';
import useExtraHours from '../../hooks/useExtraHours';
import errorMessage from '../../utils/errorMessage';
import { primaryButtonClass, secondaryButtonClass, textLinkClass } from '../../components/ui/oxford';
import AdvisingStudentPicker from '../../components/advising/AdvisingStudentPicker';
import { StatusText } from '../../components/requests/RequestList';
import { WORKFLOW_STATUS_LABELS, labelFor } from '../../constants/student';
import {
  RecordRow, RecordSheet, RecordWideRow, ReviewBody, ReviewHeader,
} from '../../components/requests/RequestReview';
import { CourseCostTable, tableCardClass } from '../../components/extra-hours/ExtraHoursParts';
import { checkLabel } from '../../constants/extraHours';
import useAuth from '../../context/useAuth';
import { canWorkInAdvising } from '../../utils/advising';

const TITLE = 'Request extra hours';
// A request needs the student's advising schedule to still be open (not processed), so the picker shows where
// each schedule stands before you choose.
const SCHEDULE_COLUMN = {
  header: 'Schedule',
  render: (student) => (student.workflowStatus
    ? <StatusText status={student.workflowStatus} label={labelFor(WORKFLOW_STATUS_LABELS, student.workflowStatus)} />
    : <span className="text-muted">Not recorded</span>),
};
const spinner = (text) => <><Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />{text}</>;

const hoursText = (n) => `${n} ${n === 1 ? 'hour' : 'hours'}`;

// Req 59, 83: why nothing can be requested, decided before anything is chosen (null = the student can ask).
function notEligibleReason({ student, onProbation, bachelorSemester, allowance, courses }) {
  if (onProbation) return `${student.fullName} is on probation, and probation students cannot receive extra hours.`;
  if (!bachelorSemester && allowance.hoursLeft === 0) {
    return `${student.fullName} already has ${allowance.committedHours} of the ${allowance.maxTotalHours} hours allowed, counting the draft and other active requests.`;
  }
  if (!courses.length) return 'None of this term’s published courses can be requested for this student.';
  if (!courses.some((course) => course.fits)) {
    return `Only ${allowance.hoursLeft} more ${allowance.hoursLeft === 1 ? 'hour' : 'hours'} can be added (up to ${allowance.maxTotalHours}), and every course that can be requested is longer.`;
  }
  return null;
}

// Req 83: what uses the student's hours (the draft, then other active requests), shown when they cap out.
function HoursUsed({ allowance }) {
  const where = (course) => (course.where === 'draft' ? 'In the draft' : `Extra-hours request (${course.status})`);
  return (
    <div className={tableCardClass} role="region" aria-label="Hours used" tabIndex={0}>
      <table className="record-table min-w-[32rem]">
        <caption className="sr-only">Courses counted against the {allowance.maxTotalHours}-hour limit</caption>
        <thead>
          <tr>
            <th scope="col">Hours used</th>
            <th scope="col">Where</th>
            <th scope="col" className="data-end">Credit hours</th>
          </tr>
        </thead>
        <tbody>
          {allowance.usedBy.map((course) => (
            <tr key={`${course.where}-${course.code}`}>
              <th scope="row" className="!font-normal">
                <span className="block font-semibold text-ink">{course.code}</span>
                {course.name && <span className="block text-ink">{course.name}</span>}
              </th>
              <td className="text-muted">{where(course)}</td>
              <td className="data-end tabular-nums">{course.creditHours}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="font-semibold">
            <th scope="row" colSpan={2}>Total</th>
            <td className="data-end tabular-nums">{allowance.committedHours} of {allowance.maxTotalHours}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

function RequestForm({ studentId, onChangeStudent }) {
  const report = useExtraHours('options', studentId);
  const navigate = useNavigate();
  const [selected, setSelected] = useState([]);
  const [quote, setQuote] = useState({ key: '', data: null, error: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!selected.length) return undefined;
    const warn = (event) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [selected.length]);

  const courses = report.data?.courses || [];
  const hours = courses.filter((c) => selected.includes(c.id)).reduce((sum, c) => sum + c.creditHours, 0);
  // The cost loads as soon as the selection changes (no separate check step); `key` ties a quote to its selection.
  const key = selected.join(',');
  useEffect(() => {
    if (!key) return undefined;
    let stale = false;
    const timer = setTimeout(() => {
      extraHoursApi.preview({ student: studentId, courses: key.split(','), requestedHours: hours })
        .then((data) => { if (!stale) setQuote({ key, data, error: '' }); })
        .catch((err) => { if (!stale) setQuote({ key, data: null, error: errorMessage(err) }); });
    }, 300);
    return () => { stale = true; clearTimeout(timer); };
  }, [key, studentId, hours]);
  const current = key && quote.key === key ? quote : null;
  const calculating = Boolean(key) && !current;
  const failed = current?.data?.eligibility.checks.filter((check) => !check.passed) || [];

  const toggle = (id, on) => {
    setSelected((list) => (on ? [...list, id] : list.filter((x) => x !== id)));
    setError('');
  };
  const submit = async () => {
    setBusy(true); setError('');
    try {
      const request = await extraHoursApi.create({ student: studentId, courses: selected, requestedHours: hours });
      navigate(`/extra-hours/${request._id}`, { replace: true, state: { submitted: true } });
    } catch (err) { setError(errorMessage(err)); setBusy(false); }
  };

  // Opened from a student's record: Back returns to it. From the sidebar there is no back link.
  const { backTo, backLabel, backState } = useBackLink(null);
  const change = <button type="button" onClick={onChangeStudent} className={secondaryButtonClass}>Change student</button>;
  if (report.loading) return <><ReviewHeader backTo={backTo} backLabel={backLabel} backState={backState} title={TITLE} actions={change} /><p role="status" className="py-8 text-muted">Loading the student’s advising schedule…</p></>;
  if (report.error) {
    return (
      <>
        <ReviewHeader backTo={backTo} backLabel={backLabel} backState={backState} title={TITLE} actions={change} />
        <div role="alert" className="space-y-1">
          <p className="font-semibold text-maroon">{report.error}</p>
          <button type="button" onClick={report.reload} className={textLinkClass}>Try again</button>
        </div>
      </>
    );
  }

  const { student, term, schedule, bachelorSemester, allowance } = report.data;
  const reason = notEligibleReason(report.data);
  const capped = Boolean(reason) && !report.data.onProbation && !bachelorSemester
    && (allowance.hoursLeft === 0 || report.data.courses.length > 0);
  const header = (
    <ReviewHeader
      backTo={backTo}
      backLabel={backLabel}
      backState={backState}
      title={TITLE}
      meta={[student.fullName, student.studentId, term.name, ...(reason ? [] : [`Schedule version ${schedule.revision}`])]}
      actions={change}
    />
  );
  // Eligibility first: when nothing can be requested, that is all the page says.
  if (reason) {
    return (
      <>
        {header}
        <RecordSheet>
          <RecordRow label="Eligibility">
            <p className="font-semibold text-ink">Not eligible</p>
            <p className="text-ink">{reason}</p>
          </RecordRow>
          {/* Capped by the hour limits: show what is taking the hours. */}
          {capped && allowance.usedBy?.length > 0 && <RecordWideRow label="Hours used"><HoursUsed allowance={allowance} /></RecordWideRow>}
        </RecordSheet>
      </>
    );
  }

  return (
    <form className="space-y-6" onSubmit={(event) => { event.preventDefault(); submit(); }}>
      {header}
      <RecordSheet>
        <RecordRow label="Eligibility">
          <p className="font-semibold text-ink">Eligible</p>
          <p className="text-ink">
            {bachelorSemester
              ? 'Bachelor semester: every course taken with the project is extra hours, at most two core and two humanities courses.'
              : `Up to ${allowance.hoursLeft} more ${allowance.hoursLeft === 1 ? 'hour' : 'hours'}: ${allowance.committedHours} of ${allowance.maxTotalHours} hours used, counting the draft and other active requests.`}
          </p>
        </RecordRow>

        {/* The tables name themselves, so they take the full width without a side label (like the graduation plan). */}
        <RecordWideRow label="Courses">
          <fieldset disabled={busy} className="min-w-0">
            <legend className="sr-only">Courses to request extra hours for</legend>
            <div className={tableCardClass} role="region" aria-label="Courses to choose from" tabIndex={0}>
              <table className="record-table min-w-[32rem]">
                <caption className="sr-only">Courses offered this term that can be requested</caption>
                <thead>
                  <tr>
                    <th scope="col" className="w-12"><span className="sr-only">Select</span></th>
                    <th scope="col">Course</th>
                    <th scope="col" className="data-end">Credit hours</th>
                  </tr>
                </thead>
                <tbody>
                  {courses.map((course) => {
                    const checked = selected.includes(course.id);
                    const blocked = !course.fits && !checked;
                    return (
                      <tr key={course.id} className={`${blocked ? '' : 'data-row-link'} ${checked ? 'bg-indigo-50' : ''}`} onClick={blocked ? undefined : () => toggle(course.id, !checked)}>
                        <td>
                          <input
                            type="checkbox"
                            name="courses"
                            value={course.id}
                            checked={checked}
                            disabled={blocked}
                            aria-label={`${course.code} ${course.name}`}
                            onChange={(event) => toggle(course.id, event.target.checked)}
                            onClick={(event) => event.stopPropagation()}
                            className="h-4 w-4 rounded-sm accent-indigo-600"
                          />
                        </td>
                        <th scope="row" className={`!font-normal ${blocked ? 'text-muted' : ''}`}>
                          <span className={`block font-semibold ${blocked ? '' : 'text-ink'}`}>{course.code}</span>
                          <span className={`block ${blocked ? '' : 'text-ink'}`}>{course.name}</span>
                          {course.inSchedule && <span className="block text-sm text-muted">Already in the draft; needs extra hours with the bachelor project</span>}
                          {blocked && <span className="block text-sm text-muted">More than the {hoursText(allowance.hoursLeft)} left</span>}
                        </th>
                        <td className={`data-end tabular-nums ${blocked ? 'text-muted' : ''}`}>{course.creditHours}</td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="font-semibold">
                    <td />
                    <th scope="row">Selected</th>
                    <td className="data-end tabular-nums">{hours}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </fieldset>
        </RecordWideRow>

        {key && (
          <RecordWideRow label="Cost">
            {calculating && <p role="status" className="flex items-center gap-2 text-muted">{spinner('Calculating the cost…')}</p>}
            {current?.error && <p role="alert" className="font-semibold text-maroon">{current.error}</p>}
            {current?.data && <CourseCostTable request={current.data} />}
            {failed.length > 0 && (
              <ul className="space-y-1">
                {failed.map((check) => (
                  <li key={check.rule} className="flex items-start gap-2 text-maroon"><X aria-hidden="true" className="mt-1 h-4 w-4 shrink-0" />{checkLabel(check)}</li>
                ))}
              </ul>
            )}
          </RecordWideRow>
        )}
      </RecordSheet>

      {error && <p role="alert" className="font-semibold text-maroon">{error}</p>}
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
        <p className="text-muted">Approval alone will not activate these courses.</p>
        <button type="submit" className={primaryButtonClass} disabled={!current?.data?.eligibility.passed || busy}>
          {busy ? spinner('Requesting…') : 'Request extra hours'}
        </button>
      </div>
    </form>
  );
}

export default function ExtraHoursNewPage() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const studentId = params.get('student');
  // Reached by URL only: the list page hides this action for an Advisor removed from the advising system.
  if (!canWorkInAdvising(user)) {
    return (
      <ReviewBody>
        <h1 className="font-serif text-4xl font-semibold text-ink">You can’t request extra hours</h1>
        <p className="max-w-prose text-muted">You are not in the advising system, so you cannot request extra hours.</p>
      </ReviewBody>
    );
  }
  return (
    <ReviewBody>
      {studentId
        ? <RequestForm key={studentId} studentId={studentId} onChangeStudent={() => setParams({})} />
        : <AdvisingStudentPicker title={TITLE} onChoose={(id) => setParams({ student: id })} extraColumn={SCHEDULE_COLUMN} />}
    </ReviewBody>
  );
}
