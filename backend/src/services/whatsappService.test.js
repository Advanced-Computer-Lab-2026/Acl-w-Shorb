import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nextClass } from './whatsappService.js';

const term = {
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

test('next class follows Cairo wall time across a daylight saving change', () => {
  const schedule = { items: [classItem('CSEN 101', 'THU', 600)] };
  assert.equal(nextClass(schedule, term, new Date('2026-10-24T08:00:00Z')).start.toISOString(), '2026-10-29T07:00:00.000Z');
  assert.equal(nextClass(schedule, term, new Date('2026-10-30T08:00:00Z')).start.toISOString(), '2026-11-05T08:00:00.000Z');
  assert.equal(nextClass(schedule, term, new Date('2026-11-05T08:00:01Z')), null);
});

test('next class uses the first teaching week and ignores revoked courses', () => {
  const schedule = { items: [classItem('CSEN 102', 'THU', 540, 'revoked'), classItem('CSEN 101', 'THU', 600)] };
  const next = nextClass(schedule, term, new Date('2026-09-20T12:00:00Z'));
  assert.equal(next.summary, 'CSEN 101 Lecture');
  assert.equal(next.start.toISOString(), '2026-10-01T07:00:00.000Z');
  assert.equal(next.room, 'H1');
});
