// Names and availability of slot options (Req 47 slot-change review, Req 75-77 advising slot assignment).
// A slot here is what the backend's slotComparison.comparisonSlot() returns.
import { COMPONENT_LABELS, labelFor } from '../constants/student';
import { meetingLabel } from './slotChanges';

/** "Tutorial 3", or the slot's own label, e.g. "Tut 3" (for tables where the course is already known). */
export function slotName(slot) {
  return slot.label || `${labelFor(COMPONENT_LABELS, slot.type)} ${slot.groupNumber}`;
}

/** "CSEN 501 Tutorial 3", or the slot's own label, e.g. "CSEN 501 T03". */
export function slotTitle(courseCode, slot) {
  return `${courseCode} ${slotName(slot)}`;
}

/** "CS 5 · Group 1" for a slot tagged with a study group, otherwise null. */
export function cohortLabel(cohort) {
  return cohort ? `${cohort.major} ${cohort.semester} · Group ${cohort.studyGroup}` : null;
}

/** Two cohorts can both have a "Tutorial 3", so confirmations name the cohort and first meeting too. */
export function fullSlotTitle(courseCode, slot) {
  const extra = [cohortLabel(slot.cohort), slot.meetings?.[0] && meetingLabel(slot.meetings[0])].filter(Boolean).join(', ');
  return `${slotTitle(courseCode, slot)}${extra ? ` (${extra})` : ''}`;
}

/** Why a slot cannot be chosen ('Full' or 'Clashes'), or null when it can. */
export function unavailableReason(slot) {
  if (slot.remainingSeats <= 0) return 'Full';
  if (slot.clashes.length) return 'Clashes';
  return null;
}
