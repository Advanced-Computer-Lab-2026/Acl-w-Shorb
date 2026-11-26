// Req 16: create an academic term. Req 17: update one. Both set the term, teaching and deadline dates;
// the backend blocks advising and swap actions after their deadline. The date rules (termRules.js) are
// checked as the form is filled; picking a year and season pre-fills a typical calendar.
import { useState } from 'react';
import Dialog from '../ui/Dialog';
import { ProblemText } from '../ui/ProblemAlert';
import { SelectField, TextField } from '../ui/FormFields';
import { primaryButtonClass, secondaryButtonClass } from '../ui/oxford';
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

// One part of the form, labelled like the rows of a record sheet (small caps), with an optional one-line note.
function Section({ title, description, children }) {
  return (
    <section className="space-y-3 border-t border-rule pt-5 first:border-t-0 first:pt-0">
      <div>
        <h3 className="text-[13px] font-semibold uppercase tracking-[0.08em] text-muted">{title}</h3>
        {description && <p className="mt-1 text-sm text-muted">{description}</p>}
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
      size="lg"
      title={editing ? `Edit ${term.name}` : 'New academic term'}
      description={editing ? 'New deadlines apply straight away.' : 'Pick the year and season; a typical calendar is filled in for you.'}
      busy={saving}
      onClose={onClose}
      onSubmit={submit}
      footer={(
        <>
          <button type="button" onClick={onClose} disabled={saving} className={secondaryButtonClass}>Cancel</button>
          <button type="submit" disabled={saving} className={primaryButtonClass}>{saving ? 'Saving…' : editing ? 'Save changes' : 'Create term'}</button>
        </>
      )}
    >
      {problem && <div role="alert" className="rounded-sm bg-red-50 px-3 py-2 text-sm text-maroon"><ProblemText problem={problem} /></div>}

      <Section
        title="Term"
        description={editing ? 'Year and season are fixed once the term has offerings, templates or schedules.' : 'Winter teaches Sep–Jan, Spring Feb–Jun, Summer 4 weeks from Jul or Aug.'}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField appearance="portal" label="Academic year" value={values.academicYear} onChange={set('academicYear')} error={errors.academicYear} placeholder="2027/2028" />
          <SelectField appearance="portal" label="Season" value={values.season} onChange={set('season')} error={errors.season} options={SEASON_OPTIONS} placeholder="Choose a season" />
        </div>
      </Section>

      <Section title="Dates" description="The term can start up to 4 weeks before teaching and end up to 4 weeks after it.">
        <div className="grid gap-4 sm:grid-cols-2">
          {TERM_DAY_FIELDS.map(({ name: field, label }) => (
            <TextField
              key={field}
              appearance="portal"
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
        {allDatesSet && !Object.keys(findErrors()).some((f) => DATE_FIELDS.includes(f)) && (
          <p className="text-sm text-muted">
            {name}: {weeks(values.termStart, values.termEnd)} weeks, {weeks(values.teachingStart, values.teachingEnd)} of them teaching
            ({formatDay(values.teachingStart)} – {formatDay(values.teachingEnd)}).
          </p>
        )}
      </Section>

      <Section title="Deadlines" description="Actions are blocked right after the time set.">
        <div className="grid gap-4 sm:grid-cols-2">
          {TERM_DEADLINE_FIELDS.map(({ name: field, label }) => (
            <TextField
              key={field}
              appearance="portal"
              type="datetime-local"
              label={label}
              value={values[field]}
              onChange={set(field)}
              error={errors[field]}
              hint={field === 'swapDeadline' ? 'Whole-schedule swaps. Within the first 2 weeks of teaching.' : 'Advising schedules, slot changes, preferences. By the end of teaching week 2.'}
              min={bounds[field]?.min}
              max={bounds[field]?.max}
            />
          ))}
        </div>
        {pastDeadlines?.length > 0 && (
          <p className="text-sm text-maroon">
            The {pastDeadlines.map((f) => f.label.toLowerCase()).join(' and ')} {pastDeadlines.length === 1 ? 'has' : 'have'} already passed, so {pastDeadlines.length === 1 ? 'it is' : 'they are'} closed as soon as the term is created.
          </p>
        )}
      </Section>

      <Section title="Next installment" description="Optional. Used to charge deferred extra-hours payments.">
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField appearance="portal" label="Name" value={values.installmentLabel} onChange={set('installmentLabel')} error={errors.installmentLabel} placeholder="Spring 2027 installment" />
          <TextField appearance="portal" type="date" label="Due date" value={values.installmentDueDate} onChange={set('installmentDueDate')} error={errors.installmentDueDate} min={values.termStart || undefined} />
        </div>
      </Section>
    </Dialog>
  );
}
