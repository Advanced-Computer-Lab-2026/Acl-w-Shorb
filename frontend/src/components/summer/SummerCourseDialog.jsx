// Add a course to a summer round, or change one already added: the round, the maximum number of students and who
// teaches it.
// The doctor and TA lists hold the ones who already teach the course; a course nobody has taught yet lists them all.
// rounds: the rounds it can be added to, [{ round, deadlineDay }], starting on startRound (adding only).
// course: { id, code, name, creditHours }; offering: the summer course being changed (none when adding).
import { useEffect, useId, useState } from 'react';
import { X } from 'lucide-react';
import Dialog from '../ui/Dialog';
import Button from '../ui/OxfordButton';
import { controlClass, fieldLabelClass, secondaryButtonClass } from '../ui/oxford';
import { SelectField } from '../ui/FormFields';
import { formatDeadlineDay } from '../../constants/summer';
import { summerApi } from '../../api/summerApi';
import errorMessage from '../../utils/errorMessage';

const KINDS = [
  { kind: 'doctor', list: 'doctors', title: 'Doctors', add: 'Add a doctor' },
  { kind: 'ta', list: 'tas', title: 'TAs', add: 'Add a TA' },
];

function StaffPicker({ title, add, source, chosen, onAdd, onRemove, disabled }) {
  const id = useId();
  const available = source.people.filter((p) => !chosen.some((c) => c.id === p.id));
  return (
    <div className="space-y-2">
      <label htmlFor={id} className={fieldLabelClass}>{title}</label>
      <select id={id} value="" disabled={disabled || !available.length} onChange={(e) => onAdd(available.find((p) => p.id === e.target.value))} className={controlClass()}>
        <option value="">{available.length ? `${add}${source.everyone ? ' (no one has taught this yet)' : ''}…` : 'No one else to add'}</option>
        {available.map((p) => <option key={p.id} value={p.id}>{p.fullName}</option>)}
      </select>
      {chosen.length > 0 && (
        <ul aria-label={`${title} chosen`} className="flex flex-wrap gap-2">
          {chosen.map((p) => (
            <li key={p.id} className="inline-flex min-h-9 items-center gap-1 rounded-sm border border-rule bg-white pl-3 text-sm text-ink">
              {p.fullName}
              <button type="button" disabled={disabled} onClick={() => onRemove(p.id)} aria-label={`Remove ${p.fullName}`} className="grid size-9 place-items-center text-muted hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600">
                <X aria-hidden="true" className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function SummerCourseDialog({ title, description, course, offering, rounds = [], startRound, least = 1, saveLabel, onSave, onClose }) {
  const seatsId = useId();
  const [round, setRound] = useState(rounds.some((r) => r.round === startRound) ? startRound : rounds[0]?.round);
  // Once confirmed, the staff belong to the course offering; only the seats change here.
  const withStaff = !offering || offering.status === 'open';
  const [seats, setSeats] = useState(offering ? String(offering.maxStudents) : '');
  const [chosen, setChosen] = useState((offering?.instructors || []).map((i) => ({ id: i.instructorId, kind: i.kind, fullName: i.fullName })));
  const [staff, setStaff] = useState({ loading: withStaff, data: null, error: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!withStaff) return undefined;
    const controller = new AbortController();
    summerApi.instructors(course.id, { signal: controller.signal })
      .then((data) => { if (!controller.signal.aborted) setStaff({ loading: false, data, error: '' }); })
      .catch((err) => { if (!controller.signal.aborted) setStaff({ loading: false, data: null, error: errorMessage(err, 'The doctors and TAs could not be loaded.') }); });
    return () => controller.abort();
  }, [course.id, withStaff]);

  const save = async () => {
    const maxStudents = Number(seats);
    if (!Number.isInteger(maxStudents) || maxStudents < least || maxStudents > 1000) {
      setError(least > 1 ? `${least} students have registered, so enter a whole number from ${least} to 1000.` : 'Enter the maximum number of students, from 1 to 1000.');
      return;
    }
    const missing = withStaff && ['doctor', 'ta'].filter((kind) => !chosen.some((c) => c.kind === kind)).map((kind) => (kind === 'ta' ? 'one TA' : 'one doctor'));
    if (missing?.length) {
      setError(`Choose at least ${missing.join(' and ')}.`);
      return;
    }
    setBusy(true);
    setError('');
    try {
      await onSave({ ...(offering ? {} : { round }), maxStudents, ...(withStaff ? { instructors: chosen.map((c) => c.id) } : {}) });
    } catch (err) {
      setError(errorMessage(err, 'The course could not be saved.'));
      setBusy(false);
    }
  };

  return (
    <Dialog
      open
      size="md"
      appearance="record"
      title={title}
      description={description}
      busy={busy}
      onClose={onClose}
      onSubmit={save}
      footer={(
        <>
          <button type="button" onClick={onClose} disabled={busy} className={secondaryButtonClass}>Cancel</button>
          <Button type="submit" loading={busy} loadingText="Saving…" disabled={staff.loading}>{saveLabel}</Button>
        </>
      )}
    >
      <div className="space-y-5">
        {!offering && (
          <SelectField
            appearance="portal"
            label="Round"
            value={String(round)}
            disabled={busy}
            onChange={(value) => { setRound(Number(value)); setError(''); }}
            options={rounds.map((r) => ({ value: String(r.round), label: `Round ${r.round}, registration closes ${formatDeadlineDay(r.deadlineDay)}` }))}
          />
        )}
        <div className="space-y-2">
          <label htmlFor={seatsId} className={fieldLabelClass}>Maximum students</label>
          <input id={seatsId} type="number" inputMode="numeric" min={least} max="1000" value={seats} disabled={busy} onChange={(e) => { setSeats(e.target.value); setError(''); }} className={`${controlClass()} max-w-[10rem]`} />
        </div>
        {staff.loading && <p role="status" className="text-sm text-muted">Loading doctors and TAs…</p>}
        {staff.error && <p role="alert" className="text-sm text-maroon">{staff.error}</p>}
        {staff.data && KINDS.map(({ kind, list, title: name, add }) => (
          <StaffPicker
            key={kind}
            title={name}
            add={add}
            source={staff.data[list]}
            chosen={chosen.filter((c) => c.kind === kind)}
            disabled={busy}
            onAdd={(person) => person && setChosen((now) => [...now, { ...person, kind }])}
            onRemove={(id) => setChosen((now) => now.filter((c) => c.id !== id))}
          />
        ))}
        {error && <p role="alert" className="font-semibold text-maroon">{error}</p>}
      </div>
    </Dialog>
  );
}
