// Timetable helpers shared by everything that places meetings in a week
// (templates Req 28-30, slot updates Req 25, slot assignment Req 76-77, validation Req 79).
// A meeting is { day: 'SAT', startMinute: 510, endMinute: 600, room } (minutes since midnight).
import { minutesToHHmm } from '../models/_shared.js';

const DAY_LABELS = {
  SAT: 'Sat', SUN: 'Sun', MON: 'Mon', TUE: 'Tue', WED: 'Wed', THU: 'Thu', FRI: 'Fri',
};

/** CLAUDE.md clash rule: same day and the time ranges overlap. */
export function meetingsOverlap(a, b) {
  return a.day === b.day && a.startMinute < b.endMinute && b.startMinute < a.endMinute;
}

/** "Sat 08:15-09:45" */
export function describeMeeting(meeting) {
  return `${DAY_LABELS[meeting.day] || meeting.day} ${minutesToHHmm(meeting.startMinute)}-${minutesToHHmm(meeting.endMinute)}`;
}

export function describeMeetings(meetings = []) {
  return meetings.map((meeting) => `${describeMeeting(meeting)}${meeting.room ? ` in ${meeting.room}` : ''}`);
}

/**
 * Finds every clash between blocks of meetings.
 *   blocks: [{ label: 'MATH 501 Tut 1', meetings: [...], ...anything else }]
 * Returns [{ first, second, meeting }]: the two clashing blocks and the first meeting where they overlap.
 * Meetings inside the same block are never compared with each other.
 */
export function findClashes(blocks) {
  const clashes = [];
  for (let i = 0; i < blocks.length; i += 1) {
    for (let j = i + 1; j < blocks.length; j += 1) {
      const hit = blocks[i].meetings.find((a) => blocks[j].meetings.some((b) => meetingsOverlap(a, b)));
      if (hit) clashes.push({ first: blocks[i], second: blocks[j], meeting: hit });
    }
  }
  return clashes;
}
