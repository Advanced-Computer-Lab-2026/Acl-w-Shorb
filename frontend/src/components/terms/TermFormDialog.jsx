// Req 16: create an academic term. Req 17: update one. Both set the term, teaching and deadline dates;
// the backend blocks advising and swap actions after their deadline. The date rules (termRules.js) are
// checked as the form is filled; picking a year and season pre-fills a typical calendar.
import { useState } from 'react';
import { CalendarRange, AlertTriangle, Info } from 'lucide-react';
import Dialog from '../ui/Dialog';
import Button from '../ui/Button';
import Alert from '../ui/Alert';
import ProblemAlert from '../ui/ProblemAlert';
import { SelectField, TextField } from '../ui/FormFields';
import { termApi } from '../../api/termApi';
import { toProblem } from '../../utils/errorMessage';
import {
  SEASON_OPTIONS, TERM_DAY_FIELDS, TERM_DEADLINE_FIELDS, formatDay, termName,
} from '../../constants/terms';
import { toFormValues, validateTerm, toTermBody } from './termForm';
import {
  currentTermBlock, seasonBounds, suggestedDates, summerGapFor,
} from './termRules';

const DATE_FIELDS = ['termStart', 'termEnd', 'teachingStart', 'teachingEnd', 'advisingDeadline', 'swapDeadline'];
const DAY = 24 * 60 * 60 * 1000;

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

const shiftDay = (day, days) => (day ? new Date(new Date(day).getTime() + days * DAY).toISOString().slice(0, 10) : undefined);
const weeks = (from, to) => Math.round((new Date(to) - new Date(from)) / (7 * DAY));
const validDay = (day) => /^\d{4}-\d{2}-\d{2}$/.test(day || '');

// The allowed range of each date picker, so impossible dates cannot be picked (the rules still check typed ones).
function pickerBounds(values) {
  const { start = {}, end = {} } = seasonBounds(values.academicYear.trim(), values.season, values.termStart);
  const lastTeachingWeekDay = shiftDay(values.teachingStart, 7);
  return {
    termStart: start,
    termEnd: end,
    teachingStart: { min: values.termStart || undefined, max: values.termEnd || undefined },
    teachingEnd: { min: shiftDay(values.teachingStart, 1), max: values.termEnd || undefined },
    swapDeadline: validDay(values.teachingStart) ? { min: `${values.teachingStart}T00:00`, max: `${lastTeachingWeekDay}T23:59` } : {},
    advisingDeadline: validDay(values.termStart) && lastTeachingWeekDay
      ? { min: `${shiftDay(values.termStart, -56)}T00:00`, max: `${lastTeachingWeekDay}T23:59` } : {},
  };
}

export default function TermFormDialog({
  term, terms = [], onClose, onSaved,
}) {
  const editing = Boolean(term);
  const [initial] = useState(() => toFormValues(term));
  const [values, setValues] = useState(initial);
  const [suggested, setSuggested] = useState(null); // last pre-filled calendar, replaced only while untouched
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState(null);

  const set = (name) => (value) => {
    setValues((v) => {
      const next = { ...v, [name]: value };
      // New term: once year and season are known, fill in a typical calendar — unless the dates were already typed.
      if (!editing && (name === 'academicYear' || name === 'season')) {
        const untouched = DATE_FIELDS.every((f) => !v[f] || v[f] === suggested?.[f]);
        const dates = suggestedDates(next.academicYear.trim(), next.season);
        if (untouched && dates) {
          Object.assign(next, dates);
          setSuggested(dates);
        }
      }
      return next;
    });
    setErrors((e) => ({ ...e, [name]: undefined }));
  };

  // Every problem with the form, including the Summer -> next Winter gap (needs the other terms).
  const findErrors = () => {
    const found = validateTerm(values);
    const gap = summerGapFor(values, terms, term?._id);
    if (gap && !found[gap.field]) found[gap.field] = gap.message;
    return found;
  };

  const submit = async () => {
    const found = findErrors();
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
  const bounds = pickerBounds(values);
  const allDatesSet = DATE_FIELDS.every((f) => values[f]);
  const now = new Date();
  const pastDeadlines = !editing && TERM_DEADLINE_FIELDS.filter(({ name: f }) => values[f] && new Date(values[f]) < now);
  // Whether this term may become current, with the same rules as the backend (termController).
  const currentBlock = values.termStart && values.termEnd
    ? currentTermBlock({
      _id: term?._id, name, termStart: values.termStart, termEnd: values.termEnd, isCurrent: term?.isCurrent,
    }, terms, now)
    : null;

  return (
    <Dialog
      open
      size="xl"
      title={editing ? `Edit ${term.name}` : 'New academic term'}
      description={editing
        ? 'Change the term dates or deadlines. Students and staff see the new deadlines straight away.'
        : 'Pick the academic year and season first: a typical calendar is filled in for you to adjust.'}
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
        <p className="text-sm text-gray-500">
          Winter runs September to January and Spring February to June. Summer starts in July or August, lasts exactly 4 weeks, and ends at least 2 weeks before the next Winter.
          {editing && ' The academic year and season cannot change once the term has course offerings, templates or schedules.'}
        </p>
      </Section>

      <Section title="Dates" description="Term start ≤ teaching start < teaching end ≤ term end.">
        <div className="grid gap-4 sm:grid-cols-2">
          {TERM_DAY_FIELDS.map(({ name: field, label }) => (
            <TextField
              key={field}
              type="date"
              label={label}
              value={values[field]}
              onChange={set(field)}
              error={errors[field]}
              min={bounds[field]?.min}
              max={bounds[field]?.max}
            />
          ))}
        </div>
      </Section>

      <Section title="Deadlines" description="Actions are blocked right after the time shown.">
        <div className="grid gap-4 sm:grid-cols-2">
          {TERM_DEADLINE_FIELDS.map(({ name: field, label, hint }) => (
            <TextField
              key={field}
              type="datetime-local"
              label={label}
              value={values[field]}
              onChange={set(field)}
              error={errors[field]}
              hint={field === 'swapDeadline'
                ? `${hint} Must be in the first week of teaching.`
                : `${hint} From 8 weeks before the term starts to the first week of teaching.`}
              min={bounds[field]?.min}
              max={bounds[field]?.max}
            />
          ))}
        </div>
        {pastDeadlines?.length > 0 && (
          <Alert variant="warning" icon={AlertTriangle}>
            The {pastDeadlines.map((f) => f.label.toLowerCase()).join(' and ')} {pastDeadlines.length === 1 ? 'has' : 'have'} already passed, so those actions are blocked as soon as the term is created.
          </Alert>
        )}
      </Section>

      {allDatesSet && !Object.keys(findErrors()).some((f) => DATE_FIELDS.includes(f)) && (
        <Alert variant="notice" icon={Info}>
          {name}: {weeks(values.termStart, values.termEnd)} weeks, teaching {weeks(values.teachingStart, values.teachingEnd)} weeks
          ({formatDay(values.teachingStart)} to {formatDay(values.teachingEnd)}). Swaps close {new Date(values.swapDeadline).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })},
          advising {new Date(values.advisingDeadline).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}.
        </Alert>
      )}

      <Section title="Next installment (optional)" description="Due between the term start and 6 months after the term ends. Used later to charge deferred extra-hours payments.">
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Installment name" value={values.installmentLabel} onChange={set('installmentLabel')} error={errors.installmentLabel} placeholder="Spring 2027 installment" />
          <TextField type="date" label="Due date" value={values.installmentDueDate} onChange={set('installmentDueDate')} error={errors.installmentDueDate} min={values.termStart || undefined} />
        </div>
      </Section>

      {!term?.isCurrent && (
        <label className={`flex items-start gap-3 rounded-xl border border-gray-200 p-4 ${currentBlock ? 'cursor-not-allowed bg-gray-50' : 'cursor-pointer hover:bg-gray-50'}`}>
          <input
            type="checkbox"
            checked={values.isCurrent && !currentBlock}
            disabled={Boolean(currentBlock)}
            onChange={(e) => setValues((v) => ({ ...v, isCurrent: e.target.checked }))}
            className="mt-0.5 h-4 w-4 cursor-pointer rounded accent-indigo-600 disabled:cursor-not-allowed"
          />
          <span>
            <span className="block text-sm font-semibold text-gray-900">Make {name} the current term</span>
            <span className="block text-sm text-gray-500">
              {currentBlock
                ? `Not possible right now: ${currentBlock}.`
                : 'Students, advisors and coordinators work in the current term. The previous current term stops being current.'}
            </span>
          </span>
        </label>
      )}
      {term?.isCurrent && <Alert variant="notice">{term.name} is the current term. To change that, set another term as current once its teaching ends.</Alert>}
    </Dialog>
  );
}
