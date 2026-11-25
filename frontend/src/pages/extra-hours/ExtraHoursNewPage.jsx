import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { userApi } from '../../api/userApi';
import { extraHoursApi } from '../../api/extraHoursApi';
import useExtraHours from '../../hooks/useExtraHours';
import errorMessage from '../../utils/errorMessage';
import PageShell from '../../components/PageShell';
import Button from '../../components/ui/Button';
import { TextField } from '../../components/ui/FormFields';
import ExtraHoursSummary from '../../components/extra-hours/ExtraHoursSummary';
import Alert from '../../components/ui/Alert';
import useAuth from '../../context/useAuth';
import { canWorkInAdvising } from '../../utils/advising';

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
  if (report.loading) return <p role="status">Loading the student’s current advising schedule…</p>;
  if (report.error) return <div role="alert" className="space-y-3"><p className="text-red-700">{report.error}</p><Button variant="secondary" onClick={report.reload}>Try again</Button></div>;
  return <form className="space-y-6" onSubmit={(event) => { event.preventDefault(); perform('submit'); }}>
    <section aria-labelledby="request-student" className="space-y-2">
      <h2 id="request-student" className="text-xl font-semibold">{report.data.student.fullName} · {report.data.student.studentId}</h2>
      <p className="text-sm text-gray-600">{report.data.term.name} · Schedule version {report.data.schedule.revision}</p>
      <p className="max-w-prose text-sm text-gray-600">Select the additional courses. Prices and eligibility are checked from academic records. Approval alone will not activate these courses.</p>
      {report.data.bachelorSemester && <p className="max-w-prose text-sm text-gray-600">This schedule has the bachelor project, which takes the whole standard allowance. Courses taken with it are extra hours (at most two core and two humanities courses), including courses already in the draft.</p>}
    </section>
    <fieldset disabled={Boolean(busy)} className="space-y-3">
      <legend className="mb-3 text-lg font-semibold text-gray-900">Additional courses</legend>
      {!report.data.courses.length && <p className="text-gray-600">No eligible published courses are available in this term.</p>}
      <div className="divide-y divide-gray-200 rounded-xl border border-gray-200">{report.data.courses.map((course) => <label key={course.id} className="flex cursor-pointer items-start gap-3 px-4 py-4 hover:bg-gray-50">
        <input type="checkbox" name="courses" value={course.id} checked={selected.includes(course.id)} onChange={(event) => { setSelected((current) => event.target.checked ? [...current, course.id] : current.filter((id) => id !== course.id)); setQuote(null); setError(''); }} className="mt-1 h-4 w-4 shrink-0 rounded border-gray-300 accent-indigo-600 focus-visible:outline-indigo-600" />
        <span className="min-w-0 flex-1"><span className="font-semibold text-gray-900">{course.code}</span><span className="block text-sm text-gray-600">{course.name}</span>{course.inSchedule && <span className="block text-sm text-gray-600">Already in the draft; needs extra hours with the bachelor project</span>}</span><span className="shrink-0 text-sm tabular-nums text-gray-700">{course.creditHours} {course.creditHours === 1 ? 'hour' : 'hours'}</span>
      </label>)}</div>
      <TextField label="Requested credit hours" name="requestedHours" type="number" readOnly value={hours} hint="Calculated from the selected courses; partial-course hours cannot be requested." />
    </fieldset>
    {error && <p role="alert" className="text-red-700">{error}</p>}
    {quote && <ExtraHoursSummary request={quote} />}
    <div className="flex flex-wrap gap-3">
      <Button variant="secondary" disabled={!selected.length || Boolean(busy)} loading={busy === 'preview'} loadingText="Checking eligibility…" onClick={() => perform('preview')}>Check eligibility and cost</Button>
      <Button type="submit" disabled={!quote?.eligibility.passed || Boolean(busy)} loading={busy === 'submit'} loadingText="Submitting request…">Submit request</Button>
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
      <Button variant="secondary" onClick={() => setParams({})}>Choose a different student</Button>
      <RequestForm key={studentId} studentId={studentId} />
    </> : <section className="space-y-5" aria-labelledby="choose-student">
      <h2 id="choose-student" className="text-xl font-semibold text-gray-900">Choose an advising student</h2>
      <form onSubmit={findStudent} className="flex max-w-2xl flex-col items-end gap-3 sm:flex-row"><div className="w-full flex-1"><TextField label="Student ID, name or GUC email" name="studentSearch" autoComplete="off" required value={search} onChange={setSearch} /></div><Button type="submit" loading={busy} loadingText="Searching…" disabled={!search.trim()}>Find student</Button></form>
      {error && <p role="alert" className="text-red-700">{error}</p>}
      {matches && <div aria-live="polite" className="space-y-3">
        <p className="text-sm text-gray-600">{matches.length ? 'Choose the student for this request.' : 'No advising student found. Check the student ID or search by name.'}</p>
        <ul className="max-w-2xl divide-y divide-gray-200">{matches.map((student) => <li key={student.id}><button type="button" onClick={() => setParams({ student: student.id })} className="w-full rounded-lg px-3 py-4 text-left hover:bg-gray-50 focus-visible:outline-indigo-600"><span className="font-semibold text-indigo-700">{student.fullName}</span><span className="block text-sm text-gray-600">{student.studentId} · {student.email}</span></button></li>)}</ul>
      </div>}
    </section>}
  </PageShell>;
}
