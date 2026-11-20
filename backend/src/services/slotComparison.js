/**
 * Slot options for ONE course component of a student's schedule, shared by
 *   Req 47     comparing a slot-change request's current slot with its alternatives, and
 *   Req 75-77  choosing a lecture / tutorial / lab slot while building an advising draft.
 * Pure functions (no database): each slot is shown with its meetings, remaining seats and the
 * timetable clashes it would cause with the rest of the student's schedule.
 */
import * as E from '../constants/index.js';
import { describeMeeting, meetingsOverlap } from '../utils/timetable.js';
import { sectionLabel } from './courseOfferingRules.js';

const COMPONENTS = E.values(E.COMPONENT_TYPES);
const idOf = (value) => String(value?._id ?? value ?? '');

/** Section fields every slot view needs (select them when loading sections). */
export const SLOT_FIELDS = 'offering type label groupNumber meetings capacity assignedCount major semester studyGroup instructor.fullName';

/** "CSEN 401 Tutorial 3 (CS 5)", or the slot's own label, e.g. "CSEN 401 T03". */
export const slotName = (courseCode, section) => sectionLabel(section, courseCode);

/**
 * Every other slot in the student's schedule, as clash-check blocks: all live courses and components
 * except the one being chosen (`itemId` + `componentType`). Section fields must be populated (meetings).
 */
export function otherScheduleBlocks(schedule, itemId, componentType) {
  const blocks = [];
  (schedule.items || []).forEach((item) => {
    if (item.state === E.SCHEDULE_ITEM_STATES.REVOKED) return;
    COMPONENTS.forEach((type) => {
      const section = item.sections?.[type];
      if (!section?.meetings) return;
      if (idOf(item._id) === idOf(itemId) && type === componentType) return;
      blocks.push({ label: slotName(item.courseCode, section), meetings: section.meetings });
    });
  });
  return blocks;
}

/** The clashes a slot would cause: [{ with: 'MATH 401 Lecture 1', when: 'Sat 08:15-09:45' }]. */
export function clashesFor(section, blocks) {
  const clashes = [];
  blocks.forEach((block) => {
    const hit = (section.meetings || []).find((a) => block.meetings.some((b) => meetingsOverlap(a, b)));
    if (hit) clashes.push({ with: block.label, when: describeMeeting(hit) });
  });
  return clashes;
}

/** One slot as the tables show it: meetings, seats and clashes. `available` = has a seat and no clash. */
export function comparisonSlot(section, blocks) {
  const capacity = Number(section.capacity || 0);
  const assignedCount = Number(section.assignedCount || 0);
  const remainingSeats = Math.max(0, capacity - assignedCount);
  const clashes = clashesFor(section, blocks);
  return {
    id: section._id,
    type: section.type,
    label: section.label || null,
    groupNumber: section.groupNumber,
    cohort: section.major ? { major: section.major, semester: section.semester, studyGroup: section.studyGroup } : null,
    instructor: section.instructor?.fullName || null,
    meetings: (section.meetings || []).map((m) => ({
      day: m.day, startMinute: m.startMinute, endMinute: m.endMinute, room: m.room,
    })),
    capacity,
    assignedCount,
    remainingSeats,
    clashes,
    available: remainingSeats > 0 && clashes.length === 0,
  };
}
