// Summer course registration (Sprint 3 extra feature), Administrator: every summer course opened for registration,
// with its round, price, deposit and how full it is. "New summer course" opens one (term, round, course, maximum
// students); a row opens the course with who registered, where it is confirmed or cancelled.
// Laid out like the course catalogue: title with its one action, then the table.
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Plus } from 'lucide-react';
import PageHeader from '../../components/ui/PageHeader';
import Dialog from '../../components/ui/Dialog';
import Button from '../../components/ui/OxfordButton';
import { SelectField, TextField } from '../../components/ui/FormFields';
import { StatusText } from '../../components/requests/RequestList';
import SeatsBar from '../../components/summer/SeatsBar';
import { primaryButtonClass, secondaryButtonClass, textLinkClass } from '../../components/ui/oxford';
import { summerApi } from '../../api/summerApi';
import { SUMMER_OFFERING_LABELS, formatMoney } from '../../constants/summer';
import errorMessage from '../../utils/errorMessage';
import '../../components/ui/RecordTable.css';
import '../../components/ui/DataCard.css';

const EMPTY = { termId: '', round: '1', courseId: '', maxStudents: '' };

function NewSummerCourseDialog({ onClose, onCreated }) {
  const [options, setOptions] = useState({ loading: true, terms: [], courses: [], pricePerHour: 0, error: '' });
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    summerApi.options({ signal: controller.signal })
      .then((o) => {
        if (controller.signal.aborted) return;
        setOptions({ loading: false, ...o, error: '' });
        if (o.terms.length === 1) setForm((f) => ({ ...f, termId: o.terms[0].id }));
      })
      .catch((err) => { if (!controller.signal.aborted) setOptions((o) => ({ ...o, loading: false, error: errorMessage(err, 'The summer terms and courses could not be loaded.') })); });
    return () => controller.abort();
  }, []);
  const course = options.courses.find((c) => c.id === form.courseId);
  const set = (key) => (value) => { setForm((f) => ({ ...f, [key]: value })); setError(''); };
  const submit = async () => {
    if (!form.termId || !form.courseId || !form.maxStudents) { setError('Choose the term, round and course, and give the maximum number of students.'); return; }
    setBusy(true);
    try {
      const created = await summerApi.create({ ...form, round: Number(form.round), maxStudents: Number(form.maxStudents) });
      onCreated(created);
    } catch (err) {
      setError(errorMessage(err, 'The summer course could not be opened.'));
      setBusy(false);
    }
  };
  return (
    <Dialog
      open
      appearance="record"
      title="New summer course"
      onClose={onClose}
      onSubmit={submit}
      busy={busy}
      footer={(
        <>
          <button type="button" onClick={onClose} className={secondaryButtonClass}>Cancel</button>
          <Button type="submit" loading={busy} loadingText="Opening…">Open for registration</Button>
        </>
      )}
    >
      {options.loading && <p role="status" className="text-muted">Loading summer terms and courses…</p>}
      {options.error && <p role="alert" className="font-semibold text-maroon">{options.error}</p>}
      {!options.loading && !options.error && !options.terms.length && (
        <p className="text-maroon">There is no summer term yet. Create one under Academic terms first.</p>
      )}
      {!options.loading && options.terms.length > 0 && (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField label="Summer term" value={form.termId} onChange={set('termId')} placeholder="Choose a term" options={options.terms.map((t) => ({ value: t.id, label: t.name }))} />
            <SelectField label="Round" value={form.round} onChange={set('round')} options={options.rounds.map((r) => ({ value: String(r), label: `Round ${r}` }))} />
          </div>
          <SelectField
            label="Course"
            value={form.courseId}
            onChange={set('courseId')}
            placeholder="Choose a course offered in summer"
            options={options.courses.map((c) => ({ value: c.id, label: `${c.code} ${c.name} · ${c.creditHours} h` }))}
          />
          <TextField label="Maximum students" type="number" min="1" max="1000" inputMode="numeric" value={form.maxStudents} onChange={set('maxStudents')} />
          {course && (
            <p className="text-ink">
              Price {formatMoney(course.creditHours * options.pricePerHour)} ({course.creditHours} h × {formatMoney(options.pricePerHour)})
              <span className="text-muted"> · deposit {formatMoney((course.creditHours * options.pricePerHour) / 2)}</span>
            </p>
          )}
          {error && <p role="alert" className="font-semibold text-maroon">{error}</p>}
        </div>
      )}
    </Dialog>
  );
}

export default function SummerCoursesPage() {
  const navigate = useNavigate();
  const [state, setState] = useState({ loading: true, items: [], error: '' });
  const [attempt, setAttempt] = useState(0);
  const [creating, setCreating] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    summerApi.list({ signal: controller.signal })
      .then((items) => { if (!controller.signal.aborted) setState({ loading: false, items, error: '' }); })
      .catch((err) => { if (!controller.signal.aborted) setState({ loading: false, items: [], error: errorMessage(err, 'Summer courses could not be loaded.') }); });
    return () => controller.abort();
  }, [attempt]);
  const path = (o) => `/admin/summer/${o.id}`;

  let body;
  if (state.loading) body = <p role="status" className="text-muted">Loading summer courses…</p>;
  else if (state.error) {
    body = (
      <p role="alert" className="flex flex-wrap items-center gap-x-3 text-maroon">
        {state.error}<button type="button" onClick={() => setAttempt((n) => n + 1)} className={textLinkClass}>Try again</button>
      </p>
    );
  } else if (!state.items.length) {
    body = (
      <p className="flex flex-wrap items-center gap-x-3 text-muted">
        No summer course is open for registration yet.
        <button type="button" onClick={() => setCreating(true)} className={textLinkClass}>Open the first one</button>
      </p>
    );
  } else {
    body = (
      <div className="data-card record-table-surface">
        <p className="mb-3 text-sm text-muted">{state.items.length} summer course{state.items.length === 1 ? '' : 's'}</p>
        <div className="relative overflow-x-auto" role="region" aria-label="Summer courses" tabIndex={0}>
          <table className="record-table min-w-[52rem]">
            <caption className="sr-only">Summer courses opened for registration</caption>
            <thead>
              <tr>
                <th scope="col">Course</th>
                <th scope="col">Round</th>
                <th scope="col" className="data-end">Price</th>
                <th scope="col" className="data-end">Deposit</th>
                <th scope="col">Registered</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {state.items.map((o) => (
                <tr key={o.id} className="data-row-link" onClick={() => navigate(path(o))}>
                  <th scope="row" className="!font-normal">
                    <Link to={path(o)} onClick={(e) => e.stopPropagation()} className="font-semibold text-indigo-600 hover:underline hover:underline-offset-4">{o.courseCode}</Link>
                    <span className="block text-sm text-muted">{o.courseName} · {o.creditHours} h</span>
                  </th>
                  <td className="whitespace-nowrap">Round {o.round} <span className="block text-sm text-muted">{o.term?.name}</span></td>
                  <td className="data-end whitespace-nowrap tabular-nums">{formatMoney(o.price, o.currency)}</td>
                  <td className="data-end whitespace-nowrap tabular-nums">{formatMoney(o.deposit, o.currency)}</td>
                  <td><SeatsBar taken={o.registeredCount} max={o.maxStudents} /></td>
                  <td><StatusText status={o.status} label={SUMMER_OFFERING_LABELS[o.status] || o.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Summer courses"
        actions={<button type="button" onClick={() => setCreating(true)} className={primaryButtonClass}><Plus aria-hidden="true" className="h-4 w-4" />New summer course</button>}
      />
      {body}
      {creating && (
        <NewSummerCourseDialog
          onClose={() => setCreating(false)}
          onCreated={(created) => { setCreating(false); navigate(`/admin/summer/${created.id}`); }}
        />
      )}
    </div>
  );
}
