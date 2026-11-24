// The setup of a course offering as steps, like the sections of an application form (Req 22, 25, 27):
// course -> who takes it -> teaching staff -> one step per class type -> review and publish.
// Every step saves to the draft on the server, so the Administrator can stop and come back at any time;
// what each step shows as done comes from the saved offering, never from local state.
import {
  OFFERING_STATUS, SLOT_TYPES, SLOT_TYPE_LABELS, SLOT_TYPE_PLURALS, courseSlotTypes, groupLabel,
} from '../../constants/courseOfferings';

export const setupPath = (id, step) => `/admin/offerings/${id}/setup${step ? `/${step}` : ''}`;

/** Class types this offering has a step for: the course's own, plus any it already has groups of. */
export const slotTypesOf = (offering) => SLOT_TYPES.filter(
  (t) => courseSlotTypes(offering.course).includes(t) || offering.sections.some((s) => s.type === t),
);

// Which step a problem message from the API belongs to, so the review can link straight to it.
const TYPE_IN_MESSAGE = new RegExp(`\\b(${Object.values(SLOT_TYPE_LABELS).join('|')})\\s+\\d`, 'i');
const stepOfMessage = (message) => {
  const match = TYPE_IN_MESSAGE.exec(message);
  return match ? match[1].toLowerCase() : null;
};

/**
 * Why the offering cannot be published, as [{ text, step }]. Same checks as the backend's publishProblems
 * (missing class types, catalogue, meeting counts, instructors, room / instructor clashes).
 */
export function publishBlockers(offering) {
  const missing = offering.missingComponents;
  return [
    // `missing` marks a step that is simply not done yet, as opposed to something entered that needs fixing.
    ...missing.map((t) => ({ text: `Add at least one ${SLOT_TYPE_LABELS[t].toLowerCase()}`, step: t, missing: true })),
    ...offering.catalogueProblems.map((text) => ({ text, step: 'course' })),
    ...offering.meetingProblems.map((text) => ({ text, step: stepOfMessage(text) })),
    // "has no instructors" clears itself once a class is added, so it is not repeated next to a missing class type.
    ...(offering.instructorProblems ?? [])
      .filter((text) => !(missing.length && !offering.instructors.length && text.includes('has no instructors')))
      .map((text) => ({ text, step: text.includes('has no instructors') ? 'staff' : stepOfMessage(text) || 'staff' })),
    ...offering.conflicts.map((c) => ({ text: c.message, step: stepOfMessage(c.message) })),
  ];
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function staffSummary(instructors) {
  const doctors = instructors.filter((i) => i.kind === 'doctor').length;
  const tas = instructors.filter((i) => i.kind === 'ta').length;
  const others = instructors.length - doctors - tas;
  const parts = [doctors && plural(doctors, 'doctor'), tas && `${tas} TA${tas === 1 ? '' : 's'}`, others && plural(others, 'other')].filter(Boolean);
  return parts.length ? parts.join(', ') : 'No one yet';
}

/** [{ key, label, summary, done, attention }] in the order they are filled in. */
export function setupSteps(offering) {
  const blockers = publishBlockers(offering);
  const published = offering.status === OFFERING_STATUS.PUBLISHED;
  const steps = [
    { key: 'course', label: 'Course', summary: `${offering.courseCode} · ${offering.term.name}`, done: true },
    {
      key: 'groups',
      label: 'Who takes it',
      summary: offering.eligibleGroups.length ? offering.eligibleGroups.map(groupLabel).join(', ') : 'Not set',
      done: offering.eligibleGroups.length > 0,
    },
    { key: 'staff', label: 'Teaching staff', summary: staffSummary(offering.instructors), done: offering.instructors.length > 0 },
    ...slotTypesOf(offering).map((t) => {
      const count = offering.sections.filter((s) => s.type === t).length;
      return {
        key: t,
        label: SLOT_TYPE_PLURALS[t],
        summary: count ? plural(count, 'group') : 'None yet',
        done: count > 0 && !offering.missingComponents.includes(t),
      };
    }),
    {
      key: 'review',
      label: published ? 'Review' : 'Review and publish',
      summary: published ? 'Published' : blockers.length ? `${plural(blockers.length, 'thing')} to fix` : 'Ready to publish',
      done: published,
    },
  ];
  return steps.map((s) => ({ ...s, attention: s.key !== 'review' && blockers.some((b) => b.step === s.key && !b.missing) }));
}

/** Where "Continue setup" goes: the first step that is not done yet, else the review. */
export const nextOpenStep = (offering) => setupSteps(offering).find((s) => !s.done)?.key || 'review';
