// Req 23: everything an offering holds, read-only: who takes it, who teaches it and every lecture, tutorial and
// lab group. Shown on the offering page and as the full draft on the review step; each part links to its setup step.
import { Link } from 'react-router-dom';
import ClassTable from './ClassTable';
import { setupPath, slotTypesOf } from './offeringSteps';
import {
  INSTRUCTOR_KIND_LABELS, SLOT_TYPE_LABELS, SLOT_TYPE_PLURALS, groupLabel, hoursText, requiredMeetings,
} from '../../constants/courseOfferings';
import { textLinkClass } from '../ui/oxford';

function Part({
  as: Heading, title, note, editTo, editLabel, children,
}) {
  return (
    <section aria-label={title} className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6">
        <div>
          <Heading className={Heading === 'h2' ? 'font-serif text-2xl font-semibold leading-tight text-ink' : 'text-lg font-semibold text-ink'}>{title}</Heading>
          {note && <p className="text-sm text-muted">{note}</p>}
        </div>
        {editTo && <Link to={editTo} className={textLinkClass} aria-label={editLabel}>Edit</Link>}
      </div>
      {children}
    </section>
  );
}

export default function OfferingRecord({ offering, headingLevel = 'h2', editable = false }) {
  const editTo = (step) => (editable ? setupPath(offering._id, step) : null);
  const H = headingLevel;

  return (
    <div className="space-y-12">
      <div className="grid gap-x-16 gap-y-10 md:grid-cols-2">
        <Part as={H} title="Who takes it" editTo={editTo('groups')} editLabel="Edit who takes it">
          {offering.eligibleGroups.length
            ? <p className="text-ink">{offering.eligibleGroups.map(groupLabel).join(', ')}</p>
            : <p className="text-muted">No groups set.</p>}
        </Part>

        <Part as={H} title="Teaching staff" editTo={editTo('staff')} editLabel="Edit the teaching staff">
          {offering.instructors.length ? (
            <ul className="divide-y divide-rule border-y border-rule">
              {offering.instructors.map((ins) => (
                <li key={ins.instructorId || ins.email || ins.fullName} className="flex items-baseline justify-between gap-4 py-2 text-[15px]">
                  <span className="min-w-0 text-ink [overflow-wrap:anywhere]">{ins.fullName}</span>
                  <span className={`shrink-0 text-sm ${ins.instructorId ? 'text-muted' : 'text-maroon'}`}>
                    {ins.instructorId ? (INSTRUCTOR_KIND_LABELS[ins.kind] || ins.kind) : 'Not a doctor or TA'}
                  </span>
                </li>
              ))}
            </ul>
          ) : <p className="text-muted">No one yet.</p>}
        </Part>
      </div>

      {slotTypesOf(offering).length === 0 && (
        <p className="text-muted">{offering.courseCode} has no class hours, so it has no lectures, tutorials or labs.</p>
      )}
      {slotTypesOf(offering).map((type) => {
        const slots = offering.sections.filter((s) => s.type === type);
        const hours = offering.course.contactHours?.[type] || 0;
        const meetings = requiredMeetings(offering.course, type);
        return (
          <Part
            key={type}
            as={H}
            title={SLOT_TYPE_PLURALS[type]}
            note={hours ? `${hoursText(hours)} a week · ${meetings === 1 ? 'one meeting' : `${meetings} meetings`} per group` : undefined}
            editTo={editTo(type)}
            editLabel={`Edit the ${SLOT_TYPE_PLURALS[type].toLowerCase()}`}
          >
            {slots.length
              ? <ClassTable caption={`${SLOT_TYPE_PLURALS[type]} of ${offering.courseCode}`} slots={slots} offering={offering} />
              : <p className={offering.missingComponents.includes(type) ? 'font-semibold text-maroon' : 'text-muted'}>No {SLOT_TYPE_LABELS[type].toLowerCase()}s yet.</p>}
          </Part>
        );
      })}
    </div>
  );
}
