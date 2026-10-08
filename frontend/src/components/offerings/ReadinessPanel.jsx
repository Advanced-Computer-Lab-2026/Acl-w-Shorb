// Req 27: what still stops a draft offering from being published, straight from the API
// (missing components, catalogue problems, meeting counts, instructors, room / instructor conflicts) plus warnings.
import { CheckCircle2, AlertTriangle, Info } from 'lucide-react';
import Alert from '../ui/Alert';
import { OFFERING_STATUS, hoursText } from '../../constants/courseOfferings';

function List({ items }) {
  if (items.length === 1) return <p className="mt-1">{items[0]}</p>;
  return (
    <ul className="mt-1 list-disc space-y-0.5 pl-4">
      {items.map((t) => <li key={t}>{t}</li>)}
    </ul>
  );
}

export default function ReadinessPanel({ offering }) {
  const { course, courseCode } = offering;
  const blockers = [
    ...offering.catalogueProblems,
    ...offering.missingComponents.map((t) => `No ${t} group yet (${courseCode} has ${hoursText(course.contactHours[t])} of ${t} a week)`),
    ...offering.meetingProblems,
    ...(offering.instructorProblems ?? []),
    ...offering.conflicts.map((c) => c.message),
  ];
  const draft = offering.status === OFFERING_STATUS.DRAFT;

  return (
    <div className="space-y-3">
      {draft && blockers.length === 0 && (
        <Alert variant="success" icon={CheckCircle2}>
          <p className="font-semibold">Ready to publish</p>
          <p>Students can only be scheduled into this offering once it is published.</p>
        </Alert>
      )}
      {blockers.length > 0 && (
        <Alert variant="warning" icon={AlertTriangle}>
          <p className="font-semibold">{draft ? 'Not ready to publish yet' : 'This published offering has problems'}</p>
          <List items={blockers} />
        </Alert>
      )}
      {offering.warnings.length > 0 && (
        <Alert variant="notice" icon={Info}>
          {offering.warnings.length === 1 ? offering.warnings[0] : <List items={offering.warnings} />}
        </Alert>
      )}
    </div>
  );
}
