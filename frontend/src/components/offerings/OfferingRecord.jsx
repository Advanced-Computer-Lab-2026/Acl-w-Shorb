// Req 23: everything an offering holds, read-only, in two parts:
//   People   who takes it and who teaches it, as a labelled record (doctors and TAs on their own lines)
//   Classes  a one-line summary, then one tab per class type (lectures / tutorials / labs) with its table
// Shown on the offering page and as the full draft on the review step; each part links to its setup step.
// The open tab is kept in the URL (?classes=tutorial) so it survives a reload and the back button.
import { useId, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import ClassTable from './ClassTable';
import { setupPath, slotTypesOf } from './offeringSteps';
import {
  SLOT_TYPE_LABELS, SLOT_TYPE_PLURALS, groupLabel, hoursText, requiredMeetings,
} from '../../constants/courseOfferings';
import { textLinkClass } from '../ui/oxford';

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function SectionHeading({
  as: Heading, id, title, children,
}) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-b border-rule pb-3">
      <Heading id={id} className={Heading === 'h2' ? 'font-serif text-2xl font-semibold leading-tight text-ink' : 'font-serif text-xl font-semibold leading-tight text-ink'}>{title}</Heading>
      {children}
    </div>
  );
}

// One labelled line of the People record; the Edit link sits at the end of the line it edits.
function Line({
  label, editTo, editLabel, children,
}) {
  return (
    <div className="grid gap-x-8 gap-y-1 border-b border-rule py-4 sm:grid-cols-[10rem_minmax(0,1fr)_auto]">
      <dt className="text-sm font-semibold text-ink">{label}</dt>
      <dd className="min-w-0 text-ink">{children}</dd>
      <dd className="sm:text-right">{editTo && <Link to={editTo} className={`${textLinkClass} !min-h-0`} aria-label={editLabel}>Edit</Link>}</dd>
    </div>
  );
}

// The first few names, and a button that shows the rest (and hides them again).
const SHOWN_NAMES = 3;
function Names({ people, what }) {
  const [open, setOpen] = useState(false);
  if (!people.length) return <span className="text-muted">None yet</span>;
  const hidden = people.length - SHOWN_NAMES;
  const shown = open || hidden <= 0 ? people : people.slice(0, SHOWN_NAMES);
  return (
    <>
      {shown.map((i) => i.fullName).join(', ')}
      {hidden > 0 && (
        <>
          {!open && <span aria-hidden="true">, …</span>}{' '}
          <button
            type="button"
            onClick={() => setOpen((value) => !value)}
            aria-expanded={open}
            aria-label={open ? `Show fewer ${what}` : `Show ${hidden} more ${what}`}
            className="whitespace-nowrap text-sm font-semibold text-indigo-600 underline decoration-1 underline-offset-4 hover:decoration-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
          >
            {open ? 'Show less' : `+${hidden} more`}
          </button>
        </>
      )}
    </>
  );
}

function People({ offering, editTo, headingLevel }) {
  const headingId = useId();
  const doctors = offering.instructors.filter((i) => i.kind === 'doctor');
  const tas = offering.instructors.filter((i) => i.kind === 'ta');
  const others = offering.instructors.filter((i) => !i.instructorId);
  const names = (list) => list.map((i) => i.fullName).join(', ');

  return (
    <section aria-labelledby={headingId}>
      <SectionHeading as={headingLevel} id={headingId} title="People" />
      <dl>
        <Line label="Taken by" editTo={editTo('groups')} editLabel="Edit who takes it">
          {offering.eligibleGroups.length ? offering.eligibleGroups.map(groupLabel).join(', ') : <span className="text-muted">No groups set</span>}
        </Line>
        <Line label={`Doctors${doctors.length ? ` (${doctors.length})` : ''}`} editTo={editTo('staff')} editLabel="Edit the doctors">
          <Names people={doctors} what="doctors" />
        </Line>
        <Line label={`TAs${tas.length ? ` (${tas.length})` : ''}`} editTo={editTo('staff')} editLabel="Edit the TAs">
          <Names people={tas} what="TAs" />
        </Line>
        {others.length > 0 && (
          <Line label="Not a doctor or TA">
            <span className="text-maroon">{names(others)}</span>
          </Line>
        )}
      </dl>
    </section>
  );
}

function Classes({ offering, editTo, headingLevel }) {
  const headingId = useId();
  const tabsId = useId();
  const [params, setParams] = useSearchParams();
  const types = slotTypesOf(offering);
  const asked = params.get('classes');
  const current = types.includes(asked) ? asked : types[0];

  const counts = Object.fromEntries(types.map((t) => [t, offering.sections.filter((s) => s.type === t).length]));
  const seats = offering.sections.reduce((n, s) => n + s.capacity, 0);
  const taken = offering.sections.reduce((n, s) => n + s.assignedCount, 0);
  const summary = [
    types.map((t) => plural(counts[t], SLOT_TYPE_LABELS[t].toLowerCase())).join(' · '),
    offering.sections.length ? `${seats.toLocaleString()} seats, ${taken.toLocaleString()} taken` : null,
  ].filter(Boolean).join(' · ');

  const select = (type) => setParams((prev) => {
    const next = new URLSearchParams(prev);
    if (type === types[0]) next.delete('classes'); else next.set('classes', type);
    return next;
  }, { replace: true });

  // Arrow keys move between the tabs, as in any tab list.
  const onKeyDown = (event) => {
    const index = types.indexOf(current);
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const next = types[(index + step + types.length) % types.length];
    select(next);
    document.getElementById(`${tabsId}-${next}`)?.focus();
  };

  if (!types.length) {
    return (
      <section aria-labelledby={headingId}>
        <SectionHeading as={headingLevel} id={headingId} title="Classes" />
        <p className="pt-4 text-muted">{offering.courseCode} has no class hours, so it has no lectures, tutorials or labs.</p>
      </section>
    );
  }

  const slots = offering.sections.filter((s) => s.type === current);
  const hours = offering.course.contactHours?.[current] || 0;
  const meetings = requiredMeetings(offering.course, current);

  return (
    <section aria-labelledby={headingId} className="space-y-5">
      <SectionHeading as={headingLevel} id={headingId} title="Classes">
        <p className="text-sm text-muted">{summary}</p>
      </SectionHeading>

      <div role="tablist" aria-label="Class types" onKeyDown={onKeyDown} className="flex gap-8 overflow-x-auto border-b border-rule">
        {types.map((type) => {
          const active = type === current;
          return (
            <button
              key={type}
              id={`${tabsId}-${type}`}
              type="button"
              role="tab"
              aria-selected={active}
              aria-controls={`${tabsId}-panel`}
              tabIndex={active ? 0 : -1}
              aria-label={`${SLOT_TYPE_PLURALS[type]}, ${plural(counts[type], 'group')}`}
              onClick={() => select(type)}
              className={`-mb-px shrink-0 border-b-2 px-1 pb-3 pt-1 text-base font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 ${
                active ? 'border-indigo-600 text-indigo-700' : 'border-transparent text-muted hover:border-muted hover:text-ink'
              }`}
            >
              {SLOT_TYPE_PLURALS[type]}
              <span className={`ml-2 text-sm tabular-nums ${offering.missingComponents.includes(type) ? 'text-maroon' : 'font-normal'}`}>{counts[type]}</span>
            </button>
          );
        })}
      </div>

      <div id={`${tabsId}-panel`} role="tabpanel" aria-labelledby={`${tabsId}-${current}`} className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6">
          <p className="text-sm text-muted">
            {hours ? `${hoursText(hours)} a week · ${meetings === 1 ? 'one meeting' : `${meetings} meetings`} per group` : `No ${SLOT_TYPE_LABELS[current].toLowerCase()} hours in the catalogue`}
          </p>
          {editTo(current) && (
            <Link to={editTo(current)} className={`${textLinkClass} !min-h-0`}>Edit {SLOT_TYPE_PLURALS[current].toLowerCase()}</Link>
          )}
        </div>
        {slots.length
          ? <ClassTable caption={`${SLOT_TYPE_PLURALS[current]} of ${offering.courseCode}`} slots={slots} offering={offering} />
          : (
            <p className={`border-t-2 border-indigo-600 py-4 ${offering.missingComponents.includes(current) ? 'font-semibold text-maroon' : 'text-muted'}`}>
              No {SLOT_TYPE_LABELS[current].toLowerCase()}s yet.
            </p>
          )}
      </div>
    </section>
  );
}

export default function OfferingRecord({ offering, headingLevel = 'h2', editable = false }) {
  const editTo = (step) => (editable ? setupPath(offering._id, step) : null);
  return (
    <div className="space-y-14">
      <People offering={offering} editTo={editTo} headingLevel={headingLevel} />
      <Classes offering={offering} editTo={editTo} headingLevel={headingLevel} />
    </div>
  );
}
