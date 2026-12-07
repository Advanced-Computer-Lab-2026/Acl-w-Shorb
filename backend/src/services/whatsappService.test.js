import assert from 'node:assert/strict';
import { test } from 'node:test';
import { classesForDay } from './whatsappService.js';

const term = {
  _id: 'active-term',
  timezone: 'Africa/Cairo',
  teachingStart: new Date('2026-10-01T00:00:00Z'),
  teachingEnd: new Date('2026-11-05T00:00:00Z'),
};

function classItem(courseCode, day, startMinute, state) {
  return {
    courseCode,
    state,
    sections: { lecture: { groupNumber: 1, meetings: [{ day, startMinute, endMinute: startMinute + 90, room: 'H1' }] } },
  };
}

test('day schedules use the campus date, include earlier classes, and stop at the end of term', () => {
  const schedule = { items: [classItem('CSEN 102', 'THU', 660), classItem('CSEN 101', 'THU', 600)] };
  const eveningInCairo = new Date('2026-11-05T16:00:00Z');
  const beforeLocalMidnight = new Date('2026-11-04T21:00:00Z');
  const afterLocalMidnight = new Date('2026-11-04T22:00:00Z');

  assert.deepEqual(classesForDay(schedule, term, 0, beforeLocalMidnight), []);
  assert.deepEqual(classesForDay(schedule, term, 1, beforeLocalMidnight), classesForDay(schedule, term, 0, afterLocalMidnight));
  assert.deepEqual(classesForDay(schedule, term, 0, eveningInCairo).map((event) => event.summary), ['CSEN 101 Lecture', 'CSEN 102 Lecture']);
  assert.deepEqual(classesForDay(schedule, term, 0, new Date('2026-11-12T10:00:00Z')), []);
});
