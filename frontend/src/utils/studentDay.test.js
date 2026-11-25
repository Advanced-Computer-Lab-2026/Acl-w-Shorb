import test from 'node:test';
import assert from 'node:assert/strict';
import { studentDay, timelinePosition } from './studentDay.js';

function meeting(name, day, startTime, endTime) {
  return { courseName: name, day, startTime, endTime };
}

const week = [
  meeting('Lab', 'WED', '12:00', '14:00'),
  meeting('Lecture', 'WED', '09:00', '10:30'),
  meeting('Tutorial', 'THU', '08:15', '09:45'),
];

test('sorts classes without adding stops in the gaps', () => {
  const day = studentDay([...week, meeting('Overlap', 'WED', '09:15', '10:00')], new Date('2026-11-25T09:20:00Z'));
  assert.equal(day.now, 680);
  assert.equal(day.upcoming.name, 'Lab');
  assert.deepEqual(day.sessions.map(session => session.name), ['Lecture', 'Overlap', 'Lab']);
});

test('uses inclusive starts and exclusive ends', () => {
  const atStart = studentDay(week, new Date('2026-11-25T10:00:00Z'));
  assert.equal(atStart.active.name, 'Lab');
  const atEnd = studentDay(week, new Date('2026-11-25T12:00:00Z'));
  assert.equal(atEnd.active, undefined);
  assert.equal(atEnd.upcoming, undefined);
});

test('rolls over to the next day at midnight in Cairo', () => {
  const wednesday = studentDay(week, new Date('2026-12-30T21:59:00Z'));
  const thursday = studentDay(week, new Date('2026-12-30T22:00:00Z'));
  assert.equal(wednesday.date, '2026-12-30');
  assert.equal(thursday.date, '2026-12-31');
  assert.equal(thursday.now, 0);
  assert.equal(thursday.upcoming.name, 'Tutorial');
});

test('empty schedules and invalid times leave the timeline empty', () => {
  const day = studentDay([meeting('Unknown', 'WED', '', '09:00')], new Date('2026-11-25T09:20:00Z'));
  assert.deepEqual(day.sessions, []);
  assert.deepEqual(day.bounds, { start: 495, end: 1035 });
});

test('holds the same time at the same position across days with different schedules', () => {
  const events = [...week, meeting('Seminar', 'WED', '13:45', '15:15'), meeting('Workshop', 'THU', '13:45', '15:15')];
  const instant = new Date('2026-11-25T11:45:00Z');
  const today = studentDay(events, instant);
  const nextDay = studentDay(events, new Date('2026-11-26T11:45:00Z'));
  const todayPosition = timelinePosition(today.sessions.at(-1).start, today.bounds);
  const nextDayPosition = timelinePosition(nextDay.sessions[1].start, nextDay.bounds);
  assert.equal(todayPosition, nextDayPosition);
  assert.equal(todayPosition, 100 * (330 / 540));
  assert.equal(timelinePosition(450, today.bounds), 0);
  assert.equal(timelinePosition(1080, today.bounds), 100);
});

test('includes older meetings outside teaching hours in the shared scale', () => {
  const events = [...week, meeting('Early class', 'THU', '08:00', '09:00')];
  const instant = new Date('2026-11-25T10:00:00Z');
  assert.deepEqual(studentDay(events, instant).bounds, { start: 480, end: 1035 });
  assert.deepEqual(studentDay(events, new Date('2026-11-26T10:00:00Z')).bounds, { start: 480, end: 1035 });
});
