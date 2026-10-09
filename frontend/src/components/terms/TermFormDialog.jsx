// Req 16: create an academic term. Req 17: update one. Both set the term, teaching and deadline dates;
// the backend blocks advising and swap actions after their deadline.
import { useState } from 'react';
import { CalendarRange } from 'lucide-react';
import Dialog from '../ui/Dialog';
import Button from '../ui/Button';
import Alert from '../ui/Alert';
import ProblemAlert from '../ui/ProblemAlert';
import { SelectField, TextField } from '../ui/FormFields';
import { termApi } from '../../api/termApi';
import { toProblem } from '../../utils/errorMessage';
import {
  SEASON_OPTIONS, TERM_DAY_FIELDS, TERM_DEADLINE_FIELDS, termName,
} from '../../constants/terms';
import { toFormValues, validateTerm, toTermBody } from './termForm';

function Section({ title, description, children }) {
  return (
    <section className="space-y-4">
      <div>
        <h3 className="text-sm font-semibold uppercase tracking-wide text-gray-500">{title}</h3>
        {description && <p className="mt-1 text-sm text-gray-500">{description}</p>}
      </div>
      {children}
    </section>
  );
}

export default function TermFormDialog({ term, onClose, onSaved }) {
  const editing = Boolean(term);
  const [initial] = useState(() => toFormValues(term));
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState(null);

  const set = (name) => (value) => {
    setValues((v) => ({ ...v, [name]: value }));
    setErrors((e) => ({ ...e, [name]: undefined }));
  };

  const submit = async () => {
    const found = validateTerm(values);
    setErrors(found);
    if (Object.keys(found).length) return;

    const body = toTermBody(values, editing ? initial : null);
    if (editing && !Object.keys(body).length) { onClose(); return; }

    setSaving(true);
    setProblem(null);
    try {
      const saved = editing ? await termApi.update(term._id, body) : await termApi.create(body);
      await onSaved(`${saved.name} was ${editing ? 'updated' : 'created'}${saved.isCurrent && values.isCurrent ? ' and is now the current term' : ''}.`);
    } catch (err) {
      setProblem(toProblem(err, `Could not ${editing ? 'save' : 'create'} the term.`));
      setSaving(false);
    }
  };

  const name = termName(values.academicYear.trim(), values.season);

  return (
    <Dialog
      open
      size="xl"
      title={editing ? `Edit ${term.name}` : 'New academic term'}
      description={editing
        ? 'Change the term dates or deadlines. Students and staff see the new deadlines straight away.'
        : 'Set the term, teaching and deadline dates. Advising and swap actions are blocked after their deadline.'}
      busy={saving}
      onClose={onClose}
      onSubmit={submit}
      footer={(
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" loading={saving} loadingText="Saving...">{editing ? 'Save changes' : 'Create term'}</Button>
        </>
      )}
    >
      <ProblemAlert problem={problem} />

      <Section title="Term">
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Academic year" icon={CalendarRange} value={values.academicYear} onChange={set('academicYear')} error={errors.academicYear} placeholder="2027/2028" />
          <SelectField label="Season" value={values.season} onChange={set('season')} error={errors.season} options={SEASON_OPTIONS} placeholder="Choose a season" />
        </div>
        {editing && (
          <p className="text-sm text-gray-500">The academic year and season cannot change once the term has course offerings, templates or schedules.</p>
        )}
      </Section>

      <Section title="Dates" description="Teaching has to fall within the term.">
        <div className="grid gap-4 sm:grid-cols-2">
          {TERM_DAY_FIELDS.map(({ name: field, label }) => (
            <TextField key={field} type="date" label={label} value={values[field]} onChange={set(field)} error={errors[field]} />
          ))}
        </div>
      </Section>

      <Section title="Deadlines" description="Each deadline must be on or before the term end. Actions are blocked right after the time shown.">
        <div className="grid gap-4 sm:grid-cols-2">
          {TERM_DEADLINE_FIELDS.map(({ name: field, label, hint }) => (
            <TextField key={field} type="datetime-local" label={label} value={values[field]} onChange={set(field)} error={errors[field]} hint={hint} />
          ))}
        </div>
      </Section>

      <Section title="Next installment (optional)" description="Used later to charge deferred extra-hours payments.">
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Installment name" value={values.installmentLabel} onChange={set('installmentLabel')} error={errors.installmentLabel} placeholder="Spring 2027 installment" />
          <TextField type="date" label="Due date" value={values.installmentDueDate} onChange={set('installmentDueDate')} />
        </div>
      </Section>

      {!term?.isCurrent && (
        <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-gray-200 p-4 hover:bg-gray-50">
          <input
            type="checkbox"
            checked={values.isCurrent}
            onChange={(e) => setValues((v) => ({ ...v, isCurrent: e.target.checked }))}
            className="mt-0.5 h-4 w-4 cursor-pointer rounded accent-indigo-600"
          />
          <span>
            <span className="block text-sm font-semibold text-gray-900">Make {name} the current term</span>
            <span className="block text-sm text-gray-500">Students, advisors and coordinators work in the current term. The previous current term stops being current.</span>
          </span>
        </label>
      )}
      {term?.isCurrent && <Alert variant="notice">{term.name} is the current term. To change that, set another term as current.</Alert>}
    </Dialog>
  );
}
