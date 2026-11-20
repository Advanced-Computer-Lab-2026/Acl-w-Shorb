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
  TERM_MARGIN_DAYS, DEADLINE_WEEKS, fitAfterPreviousTerm, neighbourGapsFor, suggestedDates, teachingBounds,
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
// The term end is a whole day (midnight UTC); the backend treats the term as over right after it.
const isTermOver = (day, now = new Date()) => validDay(day) && new Date(day) < now;

// The allowed range of each date picker, so impossible dates cannot be picked (the rules still check typed ones).
function pickerBounds(values) {
  const { start = {}, end = {} } = teachingBounds(values.academicYear.trim(), values.season, values.teachingStart);
  const deadlineLastDay = shiftDay(values.teachingStart, DEADLINE_WEEKS * 7);
  return {
    teachingStart: start,
    teachingEnd: end,
    termStart: { min: shiftDay(values.teachingStart, -TERM_MARGIN_DAYS), max: values.teachingStart || undefined },
    termEnd: { min: values.teachingEnd || undefined, max: shiftDay(values.teachingEnd, TERM_MARGIN_DAYS) },
    swapDeadline: validDay(values.teachingStart) ? { min: `${values.teachingStart}T00:00`, max: `${deadlineLastDay}T23:59` } : {},
    advisingDeadline: validDay(values.termStart) && deadlineLastDay
      ? { min: `${values.termStart}T00:00`, max: `${deadlineLastDay}T23:59` } : {},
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
        const dates = fitAfterPreviousTerm(suggestedDates(next.academicYear.trim(), next.season), terms);
        if (untouched && dates) {
          Object.assign(next, dates);
          setSuggested(dates);
        }
      }
      return next;
    });
    setErrors((e) => ({ ...e, [name]: undefined }));
  };

  // Every problem with the form, including the gaps to the previous and next terms (needs the other terms).
  const findErrors = () => {
    const found = validateTerm(values);
    // Same year and season as an existing term: say so, instead of the date-gap message it would also trigger.
    const year = values.academicYear.trim();
    const duplicate = terms.find((t) => t._id !== term?._id && t.academicYear === year && t.season === values.season);
    if (duplicate && !found.season) found.season = `${termName(year, values.season)} already exists. Edit it from the list instead`;
    if (duplicate) return found;
    neighbourGapsFor(values, terms, term?._id).forEach(({ field, message }) => { if (!found[field]) found[field] = message; });
    // Only current or upcoming terms can be created: an ended term is read-only (same rule as the backend).
    if (!editing && !found.termEnd && isTermOver(values.termEnd)) found.termEnd = 'This term would already have ended. Only current or upcoming terms can be created';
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
      await onSaved(`${saved.name} was ${editing ? 'updated' : 'created'}${!editing && saved.isCurrent ? ' and is now the current term' : ''}.`);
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
          Teaching runs September to January (Winter), February to June (Spring), or 4 weeks starting in July or August (Summer). Consecutive terms are at least 1 week apart.
          {editing && ' The academic year and season cannot change once the term has course offerings, templates or schedules.'}
        </p>
      </Section>

      <Section title="Dates" description="The term wraps teaching: it can start up to 4 weeks before teaching (registration and advising) and end up to 4 weeks after it (exams).">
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
                ? `${hint} Must be in the first 2 weeks of teaching.`
                : `${hint} From the term start to the end of the 2nd week of teaching.`}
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

      <Alert variant="notice" icon={Info}>
        {term?.isCurrent
          ? `${term.name} is the current term. The next term becomes current by itself when it starts.`
          : 'A term becomes the current term by itself on its start date; students, advisors and coordinators then work in it.'}
      </Alert>
    </Dialog>
  );
}
