import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { userApi } from '../../api/userApi';
import { extraHoursApi } from '../../api/extraHoursApi';
import useExtraHours from '../../hooks/useExtraHours';
import errorMessage from '../../utils/errorMessage';
import { Loader2 } from 'lucide-react';
import PageShell from '../../components/PageShell';
import { controlClass, fieldLabelClass, primaryButtonClass, secondaryButtonClass, textLinkClass } from '../../components/ui/oxford';
import ExtraHoursSummary from '../../components/extra-hours/ExtraHoursSummary';
import Alert from '../../components/ui/Alert';
import useAuth from '../../context/useAuth';
import { canWorkInAdvising } from '../../utils/advising';

// Req 83: an Advisor asks for extra credit hours for an advising student; eligibility and cost are checked before submitting.
// The same Oxford look as the Coordinator's request pages: ruled rows, square controls, navy primary action.
function RequestForm({ studentId }) {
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
  const hours = (report.data?.courses || []).filter((c) => selected.includes(c.id)).reduce((sum, c) => sum + c.creditHours, 0);
  const perform = async (action) => {
    setBusy(action); setError('');
    try {
      const body = { student: studentId, courses: selected, requestedHours: hours };
      if (action === 'preview') setQuote(await extraHoursApi.preview(body));
      else { const request = await extraHoursApi.create(body); navigate(`/extra-hours/${request._id}`, { replace: true, state: { submitted: true } }); }
    } catch (err) { setError(errorMessage(err)); }
    finally { setBusy(''); }
  };
  if (report.loading) return <p role="status" className="py-8 text-muted">Loading the student’s current advising schedule…</p>;
  if (report.error) return <div role="alert" className="space-y-3"><p className="font-semibold text-maroon">{report.error}</p><button type="button" onClick={report.reload} className={textLinkClass}>Try again</button></div>;
  const spinner = (text) => <><Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />{text}</>;
  return <form className="space-y-6" onSubmit={(event) => { event.preventDefault(); perform('submit'); }}>
    <section aria-labelledby="request-student" className="space-y-2 border border-rule border-t-2 border-t-indigo-600 bg-white p-5 sm:p-6">
      <h2 id="request-student" className="font-serif text-2xl font-semibold text-ink">{report.data.student.fullName} · <span className="tabular-nums">{report.data.student.studentId}</span></h2>
      <p className="text-muted">{report.data.term.name} · Schedule version {report.data.schedule.revision}</p>
      <p className="max-w-prose text-muted">Approval alone will not activate these courses.</p>
      {report.data.bachelorSemester && <p className="max-w-prose text-muted">This schedule has the bachelor project, which takes the whole standard allowance. Courses taken with it are extra hours (at most two core and two humanities courses), including courses already in the draft.</p>}
    </section>
    <fieldset disabled={Boolean(busy)} className="min-w-0 space-y-4 border-0 bg-white p-5 shadow-[0_0_0_1px_#dddcd7] sm:p-6">
      <legend className="float-left mb-3 w-full font-serif text-2xl font-semibold text-ink">Additional courses</legend>
      {!report.data.courses.length && <p className="text-muted">No eligible published courses are available in this term.</p>}
      <div className="divide-y divide-rule border-y border-rule bg-white">{report.data.courses.map((course) => <label key={course.id} className="flex min-h-11 cursor-pointer items-start gap-3 px-3 py-4 hover:bg-indigo-50 sm:px-4">
        <input type="checkbox" name="courses" value={course.id} checked={selected.includes(course.id)} onChange={(event) => { setSelected((current) => event.target.checked ? [...current, course.id] : current.filter((id) => id !== course.id)); setQuote(null); setError(''); }} className="mt-1 h-4 w-4 shrink-0 rounded-sm border-[#75818a] accent-indigo-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600" />
        <span className="min-w-0 flex-1"><span className="font-semibold text-ink">{course.code}</span><span className="block text-muted">{course.name}</span>{course.inSchedule && <span className="block text-sm text-muted">Already in the draft; needs extra hours with the bachelor project</span>}</span><span className="shrink-0 tabular-nums text-ink">{course.creditHours} {course.creditHours === 1 ? 'hour' : 'hours'}</span>
      </label>)}</div>
      <div className="max-w-xs space-y-1.5">
        <label htmlFor="requested-hours" className={fieldLabelClass}>Requested credit hours</label>
        <input id="requested-hours" name="requestedHours" type="number" readOnly value={hours} aria-describedby="requested-hours-hint" className={`${controlClass()} tabular-nums`} />
        <p id="requested-hours-hint" className="text-sm text-muted">Calculated from the selected courses; partial-course hours cannot be requested.</p>
      </div>
    </fieldset>
    {error && <p role="alert" className="font-semibold text-maroon">{error}</p>}
    {quote && <ExtraHoursSummary request={quote} asSheet />}
    <div className="flex flex-wrap gap-3">
      <button type="button" className={secondaryButtonClass} disabled={!selected.length || Boolean(busy)} onClick={() => perform('preview')}>{busy === 'preview' ? spinner('Checking eligibility…') : 'Check eligibility and cost'}</button>
      <button type="submit" className={primaryButtonClass} disabled={!quote?.eligibility.passed || Boolean(busy)}>{busy === 'submit' ? spinner('Submitting request…') : 'Submit request'}</button>
    </div>
  </form>;
}

export default function ExtraHoursNewPage() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const studentId = params.get('student');
  const [search, setSearch] = useState('');
  const [matches, setMatches] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const findStudent = async (event) => {
    event.preventDefault(); setBusy(true); setError(''); setMatches(null);
    try { const result = await userApi.fetchStudents({ search: search.trim(), studentType: 'advising' }); setMatches(result.data); }
    catch (err) { setError(errorMessage(err)); }
    finally { setBusy(false); }
  };
  // Reached by URL only: the list page hides this action for an Advisor removed from the advising system.
  if (!canWorkInAdvising(user)) {
    return <PageShell title="Request extra credit hours" backTo="/extra-hours" backLabel="Back to requests">
      <Alert variant="notice">You are not in the advising system, so you cannot request extra hours.</Alert>
    </PageShell>;
  }
  return <PageShell title="Request extra credit hours" backTo="/extra-hours" backLabel="Back to requests">
    {studentId ? <>
      <Link to="/students" className={textLinkClass}>Choose a different student</Link>
      <RequestForm key={studentId} studentId={studentId} />
    </> : <section className="max-w-3xl space-y-5 border border-rule bg-white p-5 sm:p-6" aria-labelledby="choose-student">
      <h2 id="choose-student" className="font-serif text-2xl font-semibold text-ink">Choose an advising student</h2>
      <form onSubmit={findStudent} className="flex max-w-2xl flex-col gap-3 sm:flex-row sm:items-end">
        <div className="w-full flex-1 space-y-1.5">
          <label htmlFor="student-search" className={fieldLabelClass}>Student ID, name or GUC email</label>
          <input id="student-search" name="studentSearch" autoComplete="off" required value={search} onChange={(event) => setSearch(event.target.value)} className={controlClass()} />
        </div>
        <button type="submit" className={primaryButtonClass} disabled={busy || !search.trim()}>{busy ? <><Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />Searching…</> : 'Find student'}</button>
      </form>
      {error && <p role="alert" className="font-semibold text-maroon">{error}</p>}
      {matches && <div aria-live="polite" className="space-y-3">
        {!matches.length && <p className="text-muted">No advising student found. Check the student ID or search by name.</p>}
        <ul className="max-w-2xl divide-y divide-rule border border-rule bg-white">{matches.map((student) => <li key={student.id}><button type="button" onClick={() => setParams({ student: student.id })} className="min-h-11 w-full px-3 py-4 text-left hover:bg-indigo-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-indigo-600"><span className="font-semibold text-indigo-600">{student.fullName}</span><span className="block tabular-nums text-muted">{student.studentId} · {student.email}</span></button></li>)}</ul>
      </div>}
    </section>}
  </PageShell>;
}
