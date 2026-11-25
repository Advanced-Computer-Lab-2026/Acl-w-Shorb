// Step 1, Req 22: the catalogue course and the term it is offered in. Choosing them creates the draft (eligible
// groups default to the course's catalogue placements on the server), so every later step saves into it.
// Once created, the course and term identify the offering and cannot change.
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search } from 'lucide-react';
import { courseOfferingApi } from '../../../api/courseOfferingApi';
import errorMessage, { toProblem } from '../../../utils/errorMessage';
import { ProblemText } from '../../ui/ProblemAlert';
import ButtonWithBlockers from '../../ui/ButtonWithBlockers';
import { SLOT_TYPES, SLOT_TYPE_LABELS } from '../../../constants/courseOfferings';
import { controlClass, fieldLabelClass, textLinkClass } from '../../ui/oxford';
import { StepFooter, StepHeading } from '../../ui/StepRail';

const hoursText = (course) => SLOT_TYPES
  .filter((t) => course.contactHours?.[t] > 0)
  .map((t) => `${SLOT_TYPE_LABELS[t]} ${course.contactHours[t]}h`)
  .join(', ');

function CourseFacts({ offering }) {
  const { course } = offering;
  const facts = [
    ['Course', `${offering.courseCode} ${course.name}`],
    ['Term', offering.term.name],
    ['Credit hours', course.creditHours],
    ['Weekly hours', hoursText(course) || 'None'],
  ];
  return (
    <dl className="flex flex-wrap gap-x-12 gap-y-4">
      {facts.map(([label, value]) => (
        <div key={label}>
          <dt className="text-sm text-muted">{label}</dt>
          <dd className="mt-0.5 text-ink">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The course of an existing draft: shown, not changed. */
export function CourseSummaryStep({ offering, onDelete }) {
  return (
    <div className="space-y-8">
      <StepHeading title="Course">The course and term can&apos;t change once the draft exists.</StepHeading>
      <CourseFacts offering={offering} />
      {onDelete && (
        <div className="flex flex-wrap items-center gap-2 text-muted">
          <span>Offering the wrong course?</span>
          <ButtonWithBlockers blockers={offering.deleteBlockers} blockedAction="delete" onClick={onDelete} className={textLinkClass.replace('text-indigo-600', 'text-maroon')} destructiveLink>Delete this draft</ButtonWithBlockers>
        </div>
      )}
    </div>
  );
}

/**
 * A new offering: choose the term and the catalogue course, then the draft is created.
 * "Continue" creates it and opens the next step; "Save and exit" creates it and goes back to the list
 * (with nothing chosen there is nothing to save, so it just leaves). `frame(content, footer)` lets the page
 * place the footer in its own pinned action bar.
 */
export default function CourseStep({
  terms, initialTermId, onCreated, onCancel, cancelTo, frame = (content, footer) => <>{content}{footer}</>,
}) {
  const openTerms = terms.filter((t) => !t.isEnded);
  const [termId, setTermId] = useState(() => (openTerms.some((t) => t._id === initialTermId) ? initialTermId : (openTerms.find((t) => t.isCurrent) || openTerms[0])?._id || ''));
  const term = openTerms.find((t) => t._id === termId);
  const [catalogue, setCatalogue] = useState({ key: null, courses: [], offered: new Set(), error: null });
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState('');
  const [courseId, setCourseId] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState(null);

  // Active catalogue courses taught in the term's season, and which of them this term already offers.
  const key = `${termId}#${attempt}`;
  useEffect(() => {
    if (!term) return undefined;
    let cancelled = false;
    Promise.all([
      courseOfferingApi.listCatalogue({ season: term.season }),
      courseOfferingApi.list({ term: term._id }),
    ]).then(([courses, { offerings }]) => {
      if (!cancelled) setCatalogue({ key, courses, offered: new Set(offerings.map((o) => o.course?._id ?? o.course)), error: null });
    }).catch((err) => {
      if (!cancelled) setCatalogue({ key, courses: [], offered: new Set(), error: errorMessage(err, 'Could not load the course catalogue.') });
    });
    return () => { cancelled = true; };
  }, [term, key]);
  const loading = Boolean(term) && catalogue.key !== key;

  // Courses that can still be offered come first.
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    const found = q
      ? catalogue.courses.filter((c) => c.code.toLowerCase().includes(q) || c.name.toLowerCase().includes(q))
      : catalogue.courses;
    return [...found].sort((a, b) => Number(catalogue.offered.has(a._id)) - Number(catalogue.offered.has(b._id)));
  }, [catalogue, query]);
  const course = catalogue.courses.find((c) => c._id === courseId);

  const create = async ({ exit = false } = {}) => {
    if (!course) {
      if (exit) onCancel();
      else setError('Choose a course from the list.');
      return;
    }
    setSaving(true);
    setProblem(null);
    try {
      const { offering } = await courseOfferingApi.create({ term: termId, course: course._id });
      onCreated(offering, { exit });
    } catch (err) {
      setProblem(toProblem(err, 'Could not create the draft.'));
      setSaving(false);
    }
  };

  if (!openTerms.length) {
    return frame(
      <div className="space-y-4">
        <StepHeading title="Course">Courses are offered in an academic term, and every term has ended.</StepHeading>
        <Link to={cancelTo} className={textLinkClass}>Back to offerings</Link>
      </div>,
      null,
    );
  }

  const content = (
    <div className="space-y-8">
      <StepHeading title="Course">
        Choose what to offer. The draft is saved as soon as you continue, so you can stop at any step and pick it up later.
      </StepHeading>

      {problem && <div role="alert" className="max-w-prose text-maroon"><ProblemText problem={problem} /></div>}

      <div className="grid gap-4 sm:grid-cols-[16rem_minmax(0,1fr)]">
        <div>
          <label htmlFor="new-offering-term" className={fieldLabelClass}>Term</label>
          <select id="new-offering-term" value={termId} onChange={(e) => { setTermId(e.target.value); setCourseId(''); }} className={`${controlClass()} mt-1`}>
            {openTerms.map((t) => <option key={t._id} value={t._id}>{t.name}{t.isCurrent ? ' (current)' : ''}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="new-offering-search" className={fieldLabelClass}>Find a course</label>
          <div className="relative mt-1">
            <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input id="new-offering-search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Code or name, e.g. CSEN 301" className={`${controlClass(Boolean(error))} pl-9`} />
          </div>
        </div>
      </div>

      <fieldset>
        <legend className="sr-only">Catalogue courses taught in {term?.season}</legend>
        <div className="border-y-2 border-t-indigo-600 border-b-rule">
          {loading && <p role="status" className="py-6 text-muted">Loading the catalogue…</p>}
          {!loading && catalogue.error && (
            <p role="alert" className="flex flex-wrap items-center gap-x-3 py-6 text-maroon">
              {catalogue.error}
              <button type="button" onClick={() => setAttempt((n) => n + 1)} className={textLinkClass}>Try again</button>
            </p>
          )}
          {!loading && !catalogue.error && matches.length === 0 && (
            <p className="py-6 text-muted">
              {catalogue.courses.length ? `No course matches “${query.trim()}”.` : `No catalogue course is taught in ${term?.season}.`}
            </p>
          )}
          {!loading && !catalogue.error && matches.length > 0 && (
            <ul className="divide-y divide-rule">
              {matches.map((c) => {
                const taken = catalogue.offered.has(c._id);
                const selected = c._id === courseId;
                return (
                  <li key={c._id}>
                    <label className={`flex items-start gap-3 px-2 py-3 ${taken ? 'cursor-not-allowed' : 'cursor-pointer hover:bg-indigo-50'} ${selected ? 'bg-indigo-50' : ''}`}>
                      <input
                        type="radio"
                        name="catalogue-course"
                        value={c._id}
                        checked={selected}
                        disabled={taken}
                        onChange={() => { setCourseId(c._id); setError(''); }}
                        className="mt-1 h-4 w-4 shrink-0 accent-[#121752]"
                      />
                      <span className="min-w-0">
                        <span className={`block text-[15px] ${taken ? 'text-muted' : 'text-ink'}`}>
                          <span className={selected ? 'font-semibold' : ''}>{c.code}</span> {c.name}
                        </span>
                        <span className="block text-sm text-muted">
                          {taken ? `Already offered in ${term?.name}` : `${c.creditHours} credit hours · ${hoursText(c) || 'no class hours'}`}
                        </span>
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        {error && <p role="alert" className="mt-2 text-sm font-semibold text-maroon">{error}</p>}
      </fieldset>
    </div>
  );

  return frame(content, (
    <StepFooter
      onExit={() => create({ exit: true })}
      onContinue={() => create()}
      busy={saving}
      busyLabel="Creating…"
    />
  ));
}
