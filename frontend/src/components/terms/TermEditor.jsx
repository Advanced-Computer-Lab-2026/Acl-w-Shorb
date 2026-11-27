// Req 16: create an academic term. Req 17: update one. Both set the term, teaching and deadline dates;
// the backend blocks advising and swap actions after their deadline. The date rules (termRules.js) are
// checked as the form is filled; picking a year and season pre-fills a typical calendar.
// New term: laid out like the catalogue's "Add a course": one page that grows. Each "Continue" checks what is shown
// so far and adds the next section underneath; the last one turns it into "Create term". The tabs at the top jump
// to a section and follow the scroll.
// Edit: laid out like "Edit course": one record sheet whose rows hold the fields, then Cancel / Save.
import { useEffect, useRef, useState } from 'react';
import { ProblemText } from '../ui/ProblemAlert';
import { RecordRow, RecordSheet } from '../requests/RequestReview';
import BackLink from '../ui/BackLink';
import { StepNavigation } from '../ui/StepRail';
import { SelectField, TextField } from '../ui/FormFields';
import { primaryButtonClass, secondaryButtonClass, textLinkClass } from '../ui/oxford';
import { termApi } from '../../api/termApi';
import { toProblem } from '../../utils/errorMessage';
import {
  SEASON_OPTIONS, TERM_DAY_FIELDS, TERM_DEADLINE_FIELDS, termName,
} from '../../constants/terms';
import { toFormValues, validateTerm, toTermBody } from './termForm';
import {
  TERM_MARGIN_DAYS, DEADLINE_WEEKS, fitAfterPreviousTerm, neighbourGapsFor, suggestedDates, teachingBounds,
} from './termRules';
import '../../pages/RecordView.css';
import '../../pages/admin/CourseFormPage.css';

const DATE_FIELDS = ['termStart', 'termEnd', 'teachingStart', 'teachingEnd', 'advisingDeadline', 'swapDeadline'];
const DAY = 24 * 60 * 60 * 1000;

// The stages of "New academic term", and the fields each one checks before the next is added.
const STATIONS = [
  { key: 'term', label: 'Year and season', fields: ['academicYear', 'season'] },
  { key: 'dates', label: 'Teaching and term dates', fields: ['teachingStart', 'teachingEnd', 'termStart', 'termEnd'] },
  { key: 'deadlines', label: 'Deadlines', fields: ['advisingDeadline', 'swapDeadline'] },
  { key: 'installment', label: 'Installment', fields: ['installmentLabel', 'installmentDueDate'] },
];
const LAST = STATIONS.length - 1;
const smooth = () => (window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');

// A part of the form: one stage of "New academic term", or one row of the edit page's record sheet.
// Either way its fields come first, with an optional one-line note under them.
function Section({ title, note, embedded, children }) {
  const body = (
    <div className="max-w-3xl space-y-3">
      {children}
      {note && <p className="text-sm text-muted">{note}</p>}
    </div>
  );
  return embedded ? body : <RecordRow label={title}>{body}</RecordRow>;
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

export default function TermEditor({
  term, terms = [], onCancel, onSaved, backTo, backLabel,
}) {
  const editing = Boolean(term);
  const [initial] = useState(() => toFormValues(term));
  const [values, setValues] = useState(initial);
  const [suggested, setSuggested] = useState(null); // last pre-filled calendar, replaced only while untouched
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState(null);
  const topRef = useRef(null);
  const sectionRefs = useRef([]);
  const shownBefore = useRef(0);
  const [shown, setShown] = useState(0); // new term: index of the last stage on the page
  const [inView, setInView] = useState(0); // new term: the stage the tabs mark as current

  // Bring the message at the top into view when saving fails.
  useEffect(() => {
    if (problem) topRef.current?.scrollIntoView({ behavior: smooth(), block: 'center' });
  }, [problem]);
  // New term: a stage just added comes to the top, and focus moves to its heading.
  useEffect(() => {
    if (shown > shownBefore.current) {
      const section = sectionRefs.current[shown];
      section?.scrollIntoView({ block: 'start', behavior: smooth() });
      section?.querySelector('h2')?.focus({ preventScroll: true });
      setInView(shown);
    }
    shownBefore.current = shown;
  }, [shown]);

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

  // New term: bring a stage into view (and mark it in the tabs).
  const showStage = (index) => {
    sectionRefs.current[index]?.scrollIntoView({ block: 'start', behavior: smooth() });
    setInView(index);
  };

  const submit = async () => {
    const found = findErrors();
    setErrors(found);
    if (Object.keys(found).length) {
      // New term: the problem may be in an earlier stage (e.g. a gap to the next term), so go back to it.
      const index = STATIONS.findIndex(({ fields }) => fields.some((f) => found[f]));
      if (!editing && index >= 0) showStage(index);
      return;
    }

    const body = toTermBody(values, editing ? initial : null);
    if (editing && !Object.keys(body).length) { onCancel(); return; }

    setSaving(true);
    setProblem(null);
    try {
      const saved = editing ? await termApi.update(term._id, body) : await termApi.create(body);
      onSaved(saved, `${saved.name} was ${editing ? 'updated' : 'created'}${!editing && saved.isCurrent ? ' and is now the current term' : ''}.`);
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
  const embedded = !editing;

  const sections = [
    <Section
      key="term"
      embedded={embedded}
      title="Term"
      note={editing ? 'Year and season are fixed once the term has offerings, templates or schedules.' : 'Pick the year and season first: a typical calendar is filled in for you.'}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField appearance="portal" label="Academic year" value={values.academicYear} onChange={set('academicYear')} error={errors.academicYear} placeholder="2027/2028" />
        <SelectField appearance="portal" label="Season" value={values.season} onChange={set('season')} error={errors.season} options={SEASON_OPTIONS} placeholder="Choose a season" />
      </div>
    </Section>,

    <Section
      key="dates"
      embedded={embedded}
      title="Dates"
      note={allDatesSet && !Object.keys(findErrors()).some((f) => DATE_FIELDS.includes(f))
        ? `${name}: ${weeks(values.termStart, values.termEnd)} weeks, ${weeks(values.teachingStart, values.teachingEnd)} of them teaching.`
        : 'Winter teaches Sep–Jan, Spring Feb–Jun, Summer 4 weeks from Jul or Aug. The term may start 4 weeks before teaching and end 4 weeks after it.'}
    >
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
    </Section>,

    <Section key="deadlines" embedded={embedded} title="Deadlines" note="Actions are blocked right after the time set. Both must be within the first 2 weeks of teaching.">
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
            hint={field === 'swapDeadline' ? 'Whole-schedule swaps between normal students.' : 'Advising schedules, slot changes and preferences.'}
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
    </Section>,

    <Section key="installment" embedded={embedded} title="Installment" note="Optional. Used to charge deferred extra-hours payments.">
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField appearance="portal" label="Name" value={values.installmentLabel} onChange={set('installmentLabel')} error={errors.installmentLabel} placeholder="Spring 2027 installment" />
        <TextField appearance="portal" type="date" label="Due date" value={values.installmentDueDate} onChange={set('installmentDueDate')} error={errors.installmentDueDate} min={values.termStart || undefined} />
      </div>
    </Section>,
  ];
  const problemAlert = problem && <div ref={topRef} role="alert" className="text-maroon"><ProblemText problem={problem} /></div>;

  // Edit: the whole term on one page, as a record sheet of fields.
  if (editing) {
    return (
      <form onSubmit={(e) => { e.preventDefault(); if (!saving) submit(); }} noValidate className="space-y-6">
        {problemAlert}
        <RecordSheet>{sections}</RecordSheet>
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <button type="button" onClick={onCancel} disabled={saving} className={secondaryButtonClass}>Cancel</button>
          <button type="submit" disabled={saving} className={primaryButtonClass}>{saving ? 'Saving…' : 'Save changes'}</button>
        </div>
      </form>
    );
  }

  const rail = STATIONS.map((station, index) => ({
    ...station,
    locked: index > shown,
    done: index < shown && !station.fields.some((f) => errors[f]),
    attention: station.fields.some((f) => errors[f]),
  }));

  const jumpTo = (key) => {
    const index = STATIONS.findIndex((station) => station.key === key);
    if (index < 0 || index > shown) return;
    showStage(index);
    sectionRefs.current[index]?.querySelector('h2')?.focus({ preventScroll: true });
  };

  // The tabs follow the scroll: the current stage is the last one whose top has reached the top of the view.
  const trackScroll = (event) => {
    const top = event.currentTarget.getBoundingClientRect().top + 96;
    let current = 0;
    sectionRefs.current.slice(0, shown + 1).forEach((section, index) => {
      if (section && section.getBoundingClientRect().top <= top) current = index;
    });
    const { scrollTop, scrollHeight, clientHeight } = event.currentTarget;
    if (scrollHeight - scrollTop - clientHeight < 4) current = shown;
    setInView(current);
  };

  // "Continue": check the stages shown so far; on a problem go to it, otherwise add the next stage.
  // On the last stage it creates the term (which checks everything, including the gaps to the other terms).
  const advance = (event) => {
    event.preventDefault();
    if (saving) return;
    if (shown === LAST) { submit(); return; }
    const checked = STATIONS.slice(0, shown + 1).flatMap(({ fields }) => fields);
    const found = Object.fromEntries(Object.entries(findErrors()).filter(([f]) => checked.includes(f)));
    setErrors(found);
    const invalid = STATIONS.findIndex(({ fields }) => fields.some((f) => found[f]));
    if (invalid >= 0) {
      const formElement = event.currentTarget;
      showStage(invalid);
      requestAnimationFrame(() => formElement.querySelector('[aria-invalid="true"]')?.focus({ preventScroll: true }));
      return;
    }
    setShown(shown + 1);
  };

  return (
    <div className="course-create">
      <BackLink to={backTo}>{backLabel}</BackLink>
      <div className="record-view course-create-wizard">
        <form onSubmit={advance} noValidate className="course-create-form" aria-labelledby="term-create-title">
          <div onScroll={trackScroll} className="course-create-content">
            <h1 id="term-create-title" className="record-title">New academic term</h1>
            <div className="record-section">
              <StepNavigation steps={rail} current={STATIONS[inView].key} onSelect={jumpTo} disabled={saving} slidingIndicator />
            </div>
            <div onScroll={trackScroll} className="course-create-body space-y-8" role="region" aria-label="Term details" tabIndex={0}>
              {problemAlert}
              {STATIONS.slice(0, shown + 1).map((station, index) => (
                <section
                  key={station.key}
                  ref={(el) => { sectionRefs.current[index] = el; }}
                  aria-labelledby={`term-section-${station.key}`}
                  className={`scroll-mt-2 space-y-4 ${index > 0 ? 'border-t border-rule pt-8 animate-step-in' : ''}`}
                >
                  <h2 id={`term-section-${station.key}`} tabIndex={-1} className="font-serif text-2xl font-semibold leading-tight text-ink focus:outline-none">{station.label}</h2>
                  {sections[index]}
                </section>
              ))}
            </div>
          </div>
          <div className="course-create-actions">
            <div className="course-create-primary-actions">
              <button type="button" className={textLinkClass} onClick={onCancel} disabled={saving}>Cancel</button>
              <button type="submit" className={`${primaryButtonClass} course-create-continue`} disabled={saving}>
                {saving ? 'Creating…' : shown < LAST ? 'Continue' : 'Create term'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
