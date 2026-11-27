// Req 83: an Advisor asks for extra credit hours for an advising student; eligibility and cost are checked before submitting.
// Laid out like the request page it turns into (ExtraHoursDetailPage): a serif title with who it is for underneath,
// one record sheet (Courses, then Cost and Eligibility once checked, with the same parts as that page), the two
// actions under the sheet. No back link: the sidebar is the way back.
import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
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
import { CourseCostTable, Eligibility, tableCardClass } from '../../components/extra-hours/ExtraHoursParts';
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

function RequestForm({ studentId, onChangeStudent }) {
  const report = useExtraHours('options', studentId);
  const navigate = useNavigate();
  const [selected, setSelected] = useState([]);
  const [quote, setQuote] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    if (!selected.length) return undefined;
    const warn = (event) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [selected.length]);
  const courses = report.data?.courses || [];
  const hours = courses.filter((c) => selected.includes(c.id)).reduce((sum, c) => sum + c.creditHours, 0);
  const toggle = (id, on) => {
    setSelected((current) => (on ? [...current, id] : current.filter((x) => x !== id)));
    setQuote(null); // a new selection needs a new check
    setError('');
  };
  const perform = async (action) => {
    setBusy(action); setError('');
    try {
      const body = { student: studentId, courses: selected, requestedHours: hours };
      if (action === 'preview') setQuote(await extraHoursApi.preview(body));
      else { const request = await extraHoursApi.create(body); navigate(`/extra-hours/${request._id}`, { replace: true, state: { submitted: true } }); }
    } catch (err) { setError(errorMessage(err)); }
    finally { setBusy(''); }
  };

  const change = <button type="button" onClick={onChangeStudent} className={secondaryButtonClass}>Change student</button>;
  if (report.loading) return <><ReviewHeader backTo={null} title={TITLE} actions={change} /><p role="status" className="py-8 text-muted">Loading the student’s advising schedule…</p></>;
  if (report.error) {
    return (
      <>
        <ReviewHeader backTo={null} title={TITLE} actions={change} />
        <div role="alert" className="space-y-1">
          <p className="font-semibold text-maroon">{report.error}</p>
          <button type="button" onClick={report.reload} className={textLinkClass}>Try again</button>
        </div>
      </>
    );
  }

  const { student, term, schedule, bachelorSemester, onProbation } = report.data;
  // Req 59, 83: a probation student cannot receive extra hours, so there is nothing to choose or price.
  if (onProbation) {
    return (
      <>
        <ReviewHeader backTo={null} title={TITLE} meta={[student.fullName, student.studentId, term.name]} actions={change} />
        <RecordSheet>
          <RecordRow label="Eligibility">
            <p className="font-semibold text-ink">Not eligible</p>
            <p className="text-ink">{student.fullName} is on probation, and probation students cannot receive extra hours.</p>
          </RecordRow>
        </RecordSheet>
      </>
    );
  }
  return (
    <form className="space-y-6" onSubmit={(event) => { event.preventDefault(); perform('submit'); }}>
      <ReviewHeader
        backTo={null}
        title={TITLE}
        meta={[student.fullName, student.studentId, term.name, `Schedule version ${schedule.revision}`]}
        actions={change}
      />

      <RecordSheet>
        {/* The tables name themselves, so they take the full width without a side label (like the graduation plan). */}
        <RecordWideRow label="Courses">
          {bachelorSemester && (
            <p className="max-w-prose text-muted">
              This schedule has the bachelor project, which takes the whole standard allowance. Courses taken with it are extra hours
              (at most two core and two humanities courses), including courses already in the draft.
            </p>
          )}
          {!courses.length ? <p className="text-muted">No eligible published courses are available in this term.</p> : (
            <fieldset disabled={Boolean(busy)} className="min-w-0">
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
                      return (
                        <tr key={course.id} className={`data-row-link ${checked ? 'bg-indigo-50' : ''}`} onClick={() => toggle(course.id, !checked)}>
                          <td>
                            <input
                              type="checkbox"
                              name="courses"
                              value={course.id}
                              checked={checked}
                              aria-label={`${course.code} ${course.name}`}
                              onChange={(event) => toggle(course.id, event.target.checked)}
                              onClick={(event) => event.stopPropagation()}
                              className="h-4 w-4 rounded-sm accent-indigo-600"
                            />
                          </td>
                          <th scope="row" className="!font-normal">
                            <span className="block font-semibold text-ink">{course.code}</span>
                            <span className="block text-ink">{course.name}</span>
                            {course.inSchedule && <span className="block text-sm text-muted">Already in the draft; needs extra hours with the bachelor project</span>}
                          </th>
                          <td className="data-end tabular-nums">{course.creditHours}</td>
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
          )}
        </RecordWideRow>
        {quote && <RecordWideRow label="Cost"><CourseCostTable request={quote} /></RecordWideRow>}
        {quote?.eligibility && <RecordRow label="Eligibility"><Eligibility eligibility={quote.eligibility} /></RecordRow>}
      </RecordSheet>

      {error && <p role="alert" className="font-semibold text-maroon">{error}</p>}
      {courses.length > 0 && (
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
          <p className="text-muted">Approval alone will not activate these courses.</p>
          <div className="flex flex-wrap justify-end gap-3">
            <button type="button" className={secondaryButtonClass} disabled={!selected.length || Boolean(busy)} onClick={() => perform('preview')}>
              {busy === 'preview' ? spinner('Checking…') : 'Check eligibility and cost'}
            </button>
            <button type="submit" className={primaryButtonClass} disabled={!quote?.eligibility.passed || Boolean(busy)}>
              {busy === 'submit' ? spinner('Submitting…') : 'Submit request'}
            </button>
          </div>
        </div>
      )}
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
