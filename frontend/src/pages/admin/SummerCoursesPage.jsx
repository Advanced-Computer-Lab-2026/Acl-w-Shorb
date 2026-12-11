// Summer course registration (Sprint 3 extra feature): choose a summer (2026, 2027 ...), then the courses of its
// Round 1 and Round 2, each round with its own registration deadline. Later summers can be prepared ahead; students
// only see the summer of the academic year they are in. Administrator: change the deadline, add courses, open one to decide.
// Coordinator (basePath /coordinator/summer): the same lists, to open a confirmed course and assign its classes.
// Laid out like Course offerings: title with its action, then the tabs, then the table card.
import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Plus } from 'lucide-react';
import PageHeader from '../../components/ui/PageHeader';
import Dialog from '../../components/ui/Dialog';
import DateField from '../../components/ui/DateField';
import Button from '../../components/ui/OxfordButton';
import TransientStatus from '../../components/ui/TransientStatus';
import { SelectField } from '../../components/ui/FormFields';
import { StatusFilter, StatusText } from '../../components/requests/RequestList';
import SeatsBar from '../../components/summer/SeatsBar';
import { primaryButtonClass, secondaryButtonClass, textLinkClass } from '../../components/ui/oxford';
import { summerApi } from '../../api/summerApi';
import { formatDeadlineDay, formatMoney, offeringStatus } from '../../constants/summer';
import errorMessage from '../../utils/errorMessage';
import '../../components/ui/RecordTable.css';
import '../../components/ui/DataCard.css';

function DeadlineDialog({ term, round, onClose, onSaved }) {
  const [day, setDay] = useState(round.deadlineDay);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const save = async () => {
    if (!day) { setError('Choose the last day to register.'); return; }
    setBusy(true);
    try {
      onSaved(await summerApi.setDeadline(term.id, round.round, day));
    } catch (err) {
      setError(errorMessage(err, 'The deadline could not be changed.'));
      setBusy(false);
    }
  };
  return (
    <Dialog
      open
      size="md"
      appearance="record"
      title={`Round ${round.round} registration deadline`}
      description={term.name}
      busy={busy}
      onClose={onClose}
      onSubmit={save}
      footer={(
        <>
          <button type="button" onClick={onClose} disabled={busy} className={secondaryButtonClass}>Cancel</button>
          <Button type="submit" loading={busy} loadingText="Saving…">Save deadline</Button>
        </>
      )}
    >
      <div className="max-w-[12rem]"><DateField label="Last day to register" value={day} onChange={(value) => { setDay(value); setError(''); }} /></div>
      {error && <p role="alert" className="font-semibold text-maroon">{error}</p>}
    </Dialog>
  );
}

// What is left to do on a course, under its status.
const todoLine = (o) => [
  o.payingCount > 0 && `${o.payingCount} paying the deposit`,
  o.status === 'confirmed' && o.owingCount > 0 && `${o.owingCount} still to pay the rest`,
  o.status === 'confirmed' && o.noClassesCount > 0 && `${o.noClassesCount} without classes`,
  o.status === 'confirmed' && o.noResultCount > 0 && `${o.noResultCount} without a result`,
].filter(Boolean).join(' · ');

export default function SummerCoursesPage({ basePath = '/admin/summer', canManage = true }) {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const round = params.get('round') === '2' ? 2 : 1;
  const termId = params.get('term') || '';
  const [state, setState] = useState({ loading: true, data: null, error: '' });
  const [attempt, setAttempt] = useState(0);
  const [editing, setEditing] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    summerApi.rounds(termId, { signal: controller.signal })
      .then((data) => { if (!controller.signal.aborted) setState({ loading: false, data, error: '' }); })
      .catch((err) => { if (!controller.signal.aborted) setState({ loading: false, data: null, error: errorMessage(err, 'Summer courses could not be loaded.') }); });
    return () => controller.abort();
  }, [termId, attempt]);

  const go = (changes) => {
    const next = new URLSearchParams(params);
    Object.entries(changes).forEach(([key, value]) => (value ? next.set(key, value) : next.delete(key)));
    setMessage('');
    setParams(next, { replace: true });
  };

  if (state.loading) return <div className="space-y-6"><PageHeader title="Summer courses" /><p role="status" className="text-muted">Loading summer courses…</p></div>;
  if (state.error) {
    return (
      <div className="space-y-6">
        <PageHeader title="Summer courses" />
        <p role="alert" className="flex flex-wrap items-center gap-x-3 text-maroon">
          {state.error}<button type="button" onClick={() => setAttempt((n) => n + 1)} className={textLinkClass}>Try again</button>
        </p>
      </div>
    );
  }
  const { terms, term, rounds } = state.data;
  if (!term) {
    return (
      <div className="space-y-6">
        <PageHeader title="Summer courses" />
        <p className="flex flex-wrap items-center gap-x-3 text-muted">
          There is no summer term yet.{canManage && <Link to="/admin/terms/new" className={textLinkClass}>Create one</Link>}
        </p>
      </div>
    );
  }

  const current = rounds.find((r) => r.round === round);
  const manage = canManage && !term.ended;
  const addTo = `/admin/summer/add?round=${round}&term=${term.id}`;
  const path = (o) => `${basePath}/${o.id}`;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Summer courses"
        actions={canManage && (
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <Link to="/admin/terms/new" className={textLinkClass}>Add a summer</Link>
            {manage && !current.deadlinePassed && <Link to={addTo} className={primaryButtonClass}><Plus aria-hidden="true" className="h-4 w-4" />Add course</Link>}
          </div>
        )}
      />
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
          <div className="w-52"><SelectField appearance="filter" label="Summer" value={term.id} onChange={(value) => go({ term: value })} options={terms.map((t) => ({ value: t.id, label: `${t.name}${t.ended ? ' (ended)' : ''}` }))} /></div>
          <StatusFilter label="Round" value={round} onChange={(value) => go({ round: value === 2 ? '2' : '' })} options={rounds.map((r) => ({ value: r.round, label: `Round ${r.round}` }))} />
        </div>
        <p className="flex min-h-[2.75rem] flex-wrap items-center gap-x-4 text-ink">
          <span>Registration {current.deadlinePassed ? 'closed' : 'closes'} <span className="font-semibold tabular-nums">{formatDeadlineDay(current.deadlineDay)}</span></span>
          {manage && <button type="button" onClick={() => { setMessage(''); setEditing(true); }} className={textLinkClass}>Change<span className="sr-only"> the Round {round} deadline</span></button>}
        </p>
      </div>
      {term.upcoming && <p className="text-muted">Students can register for {term.name} once the academic year {term.academicYear} starts.</p>}
      {message && <TransientStatus message={message} onDismiss={setMessage} />}

      {!current.offerings.length ? (
        <p className="flex flex-wrap items-center gap-x-3 text-muted">
          No courses in Round {round} yet.
          {manage && !current.deadlinePassed && <Link to={addTo} className={textLinkClass}>Add the first one</Link>}
        </p>
      ) : (
        <div className="data-card record-table-surface">
          <div className="relative overflow-x-auto" role="region" aria-label={`Round ${round} courses`} tabIndex={0}>
            <table className="record-table min-w-[56rem]">
              <caption className="sr-only">Summer courses in Round {round} of {term.name}</caption>
              <thead>
                <tr>
                  <th scope="col">Course</th>
                  <th scope="col" className="!text-center">Credits</th>
                  <th scope="col">Doctors and TAs</th>
                  <th scope="col" className="data-end">Price</th>
                  <th scope="col">Registered</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {current.offerings.map((o) => {
                  const status = offeringStatus({ ...o, upcoming: term.upcoming, academicYear: term.academicYear });
                  return (
                    <tr key={o.id} className="data-row-link" onClick={() => navigate(path(o))}>
                      <th scope="row" className="!font-normal">
                        <Link to={path(o)} onClick={(e) => e.stopPropagation()} className="font-semibold text-indigo-600 hover:underline hover:underline-offset-4">{o.courseCode}</Link>
                        <span className="block">{o.courseName}</span>
                      </th>
                      <td className="!text-center tabular-nums">{o.creditHours}</td>
                      <td>{o.instructors.length ? o.instructors.map((i) => <span key={i.instructorId} className="block whitespace-nowrap">{i.fullName}</span>) : <span className="text-muted">Not assigned</span>}</td>
                      <td className="data-end whitespace-nowrap tabular-nums">{formatMoney(o.price, o.currency)}</td>
                      <td><SeatsBar taken={o.registeredCount} max={o.maxStudents} /></td>
                      <td>
                        <StatusText status={status.value} label={status.label} />
                        {todoLine(o) && <span className="block pl-4 text-sm text-muted">{todoLine(o)}</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {editing && (
        <DeadlineDialog
          term={term}
          round={current}
          onClose={() => setEditing(false)}
          onSaved={(saved) => {
            setEditing(false);
            setMessage(`Round ${round} registration now closes on ${formatDeadlineDay(saved.deadlineDay)}.`);
            setAttempt((n) => n + 1);
          }}
        />
      )}
    </div>
  );
}
