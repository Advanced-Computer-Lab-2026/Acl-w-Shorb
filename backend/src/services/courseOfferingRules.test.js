import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseTime, normalizeDay, parseMeetings, parseCapacity, normalizeEligibleGroups, missingComponents,
  nextGroupNumbers, findResourceConflicts, findTimetableClashes, sectionLabel, sortSections, instructorKey,
  effectiveInstructor, requiredMeetingCount, meetingCountProblem, isTermEnded,
} from './courseOfferingRules.js';

const meeting = (day, start, end, room = 'C7.201') => ({ day, startMinute: start, endMinute: end, room });
const slot = (id, meetings, extra = {}) => ({ id, label: `Slot ${id}`, meetings, ...extra });

test('parseTime accepts HH:mm and whole minutes, rejects anything else', () => {
  assert.equal(parseTime('08:15'), 495);
  assert.equal(parseTime('8:15'), 495);
  assert.equal(parseTime(600), 600);
  assert.ok(Number.isNaN(parseTime('25:00')));
  assert.ok(Number.isNaN(parseTime('08:60')));
  assert.ok(Number.isNaN(parseTime('8.15')));
  assert.ok(Number.isNaN(parseTime(10.5)));
  assert.ok(Number.isNaN(parseTime(undefined)));
});

test('normalizeDay accepts codes and full names in any case', () => {
  assert.equal(normalizeDay('sat'), 'SAT');
  assert.equal(normalizeDay('Saturday'), 'SAT');
  assert.equal(normalizeDay('xyz'), null);
});

test('parseMeetings normalizes valid input', () => {
  const [m] = parseMeetings([{ day: 'sun', startTime: '10:00', endTime: '11:30', room: '  C3.104 ' }]);
  assert.deepEqual(m, { day: 'SUN', startMinute: 600, endMinute: 690, room: 'C3.104' });
});

test('parseMeetings rejects an empty list, bad times and missing rooms with every problem listed', () => {
  assert.throws(() => parseMeetings([]), { status: 400 });
  assert.throws(
    () => parseMeetings([{ day: 'SAT', startTime: '10:00', endTime: '09:00', room: '' }]),
    (err) => err.status === 400 && err.details.length === 2,
  );
});

test("parseMeetings rejects a slot whose own meetings overlap", () => {
  assert.throws(
    () => parseMeetings([
      { day: 'SAT', startTime: '08:15', endTime: '09:45', room: 'A' },
      { day: 'SAT', startTime: '09:00', endTime: '10:30', room: 'B' },
    ]),
    { status: 400 },
  );
  // Back-to-back meetings do not overlap.
  assert.equal(parseMeetings([
    { day: 'SAT', startTime: '08:15', endTime: '09:45', room: 'A' },
    { day: 'SAT', startTime: '09:45', endTime: '11:15', room: 'A' },
  ]).length, 2);
});

test('parseCapacity needs a whole number of at least 1', () => {
  assert.equal(parseCapacity('25'), 25);
  [0, -1, 2.5, 'abc', null, ''].forEach((v) => assert.throws(() => parseCapacity(v), { status: 400 }));
});

test('normalizeEligibleGroups validates, upper-cases and removes duplicates', () => {
  assert.deepEqual(
    normalizeEligibleGroups([{ major: 'cs', semester: 5 }, { major: 'CS', semester: '5' }, { major: 'ALL', semester: 1 }]),
    [{ major: 'ALL', semester: 1 }, { major: 'CS', semester: 5 }],
  );
  assert.throws(() => normalizeEligibleGroups([{ major: 'LAW', semester: 1 }]), { status: 400 });
  assert.throws(() => normalizeEligibleGroups([{ major: 'CS', semester: 13 }]), { status: 400 });
  assert.throws(() => normalizeEligibleGroups('CS'), { status: 400 });
});

test('missingComponents lists component types the course needs but has no slot for', () => {
  const course = { contactHours: { lecture: 2, tutorial: 2, lab: 2 } };
  assert.deepEqual(missingComponents(course, [{ type: 'lecture' }]), ['tutorial', 'lab']);
  assert.deepEqual(missingComponents({ contactHours: { lecture: 0, tutorial: 0, lab: 2 } }, [{ type: 'lab' }]), []);
});

test('nextGroupNumbers continues after the highest number per type', () => {
  assert.deepEqual(
    nextGroupNumbers([{ type: 'lecture', groupNumber: 1 }, { type: 'tutorial', groupNumber: 4 }]),
    { lecture: 2, tutorial: 5, lab: 1 },
  );
});

test('room conflict: same room, same day, overlapping time (room names compared loosely)', () => {
  const conflicts = findResourceConflicts(
    [slot('new', [meeting('SAT', 495, 585, 'c7.201 ')])],
    [slot('a', [meeting('SAT', 540, 630, 'C7.201')]), slot('b', [meeting('SUN', 495, 585, 'C7.201')])],
  );
  assert.equal(conflicts.length, 1);
  assert.equal(conflicts[0].type, 'room');
  assert.equal(conflicts[0].conflictingSection, 'a');
});

test('no conflict for back-to-back slots or different rooms', () => {
  assert.deepEqual(findResourceConflicts(
    [slot('new', [meeting('SAT', 495, 585)])],
    [slot('a', [meeting('SAT', 585, 675)]), slot('b', [meeting('SAT', 495, 585, 'H1')])],
  ), []);
});

test('instructor conflict matches the account, or the full name when there is no account', () => {
  const byName = findResourceConflicts(
    [slot('new', [meeting('MON', 600, 690, 'A')], { instructor: { fullName: 'Dr. Mona  Hassan' } })],
    [slot('a', [meeting('MON', 600, 690, 'B')], { instructor: { fullName: 'dr. mona hassan' } })],
  );
  assert.deepEqual(byName.map((c) => c.type), ['instructor']);

  const byUser = findResourceConflicts(
    [slot('new', [meeting('MON', 600, 690, 'A')], { instructor: { user: 'u1', fullName: 'X' } })],
    [slot('a', [meeting('MON', 600, 690, 'B')], { instructor: { user: 'u2', fullName: 'X' } })],
  );
  assert.deepEqual(byUser, []); // same name, different accounts = different people
  assert.equal(instructorKey({}), null);
});

test('a slot being updated is not compared with its own old version', () => {
  assert.deepEqual(findResourceConflicts(
    [slot('a', [meeting('SAT', 495, 585)])],
    [slot('a', [meeting('SAT', 495, 585)])],
  ), []);
});

test('new slots in the same request are compared with each other', () => {
  const conflicts = findResourceConflicts(
    [slot(undefined, [meeting('SAT', 495, 585)]), slot(undefined, [meeting('SAT', 495, 585)])],
    [],
  );
  assert.equal(conflicts.length, 1);
});

test('findTimetableClashes returns the clashing slots of a timetable', () => {
  const clashes = findTimetableClashes(
    [meeting('TUE', 600, 690)],
    [{ label: 'MATH 501 Lecture 1', meetings: [meeting('TUE', 650, 740, 'X')] }, { label: 'OK', meetings: [meeting('WED', 600, 690)] }],
  );
  assert.deepEqual(clashes, ['MATH 501 Lecture 1']);
});

test('effectiveInstructor: own instructor wins; a sole offering instructor teaches lecture groups only', () => {
  const lecturer = { fullName: 'Dr. Lecturer' };
  const ta = { fullName: 'TA One' };
  assert.equal(effectiveInstructor({ type: 'tutorial', instructor: ta }, [lecturer]), ta);
  assert.equal(effectiveInstructor({ type: 'lecture' }, [lecturer]), lecturer);
  assert.equal(effectiveInstructor({ type: 'tutorial' }, [lecturer]), undefined);
  assert.equal(effectiveInstructor({ type: 'lecture' }, [lecturer, ta]), undefined); // unknown which one
});

test('parallel tutorials without their own instructor do not clash; two lectures of a sole lecturer do', () => {
  const offeringInstructors = [{ fullName: 'Dr. Lecturer' }];
  const asSlot = (id, type, room) => slot(id, [meeting('SAT', 495, 585, room)], { instructor: effectiveInstructor({ type }, offeringInstructors) });
  assert.deepEqual(findResourceConflicts([asSlot('t1', 'tutorial', 'A'), asSlot('t2', 'tutorial', 'B')], []), []);
  assert.deepEqual(
    findResourceConflicts([asSlot('l1', 'lecture', 'H1'), asSlot('l2', 'lecture', 'H2')], []).map((c) => c.type),
    ['instructor'],
  );
});

test('requiredMeetingCount: 2 contact hours = 1 meeting, rounded up', () => {
  const course = { contactHours: { lecture: 3, tutorial: 2, lab: 0 } };
  assert.equal(requiredMeetingCount(course, 'lecture'), 2);
  assert.equal(requiredMeetingCount(course, 'tutorial'), 1);
  assert.equal(requiredMeetingCount({ contactHours: { lecture: 1 } }, 'lecture'), 1);
  assert.equal(requiredMeetingCount(course, 'lab'), 0);
});

test('meetingCountProblem: exact count required, and no groups of a type without hours', () => {
  const math = { code: 'MATH 103', contactHours: { lecture: 4, tutorial: 4, lab: 0 } };
  const twoMeetings = [meeting('SAT', 495, 585), meeting('MON', 495, 585)];
  assert.equal(meetingCountProblem(math, { type: 'lecture', groupNumber: 1, meetings: twoMeetings }), null);
  assert.match(meetingCountProblem(math, { type: 'lecture', groupNumber: 1, meetings: [twoMeetings[0]] }), /needs exactly 2 meetings/);
  assert.match(meetingCountProblem(math, { type: 'lab', groupNumber: 1, meetings: [twoMeetings[0]] }), /has no lab hours/);
});

test('sectionLabel and sortSections', () => {
  assert.equal(sectionLabel({ type: 'tutorial', groupNumber: 7 }, 'CSEN 301'), 'CSEN 301 Tutorial 7');
  assert.equal(sectionLabel({ type: 'tutorial', groupNumber: 7, label: 'T07' }, 'CSEN 301'), 'CSEN 301 T07');
  const sorted = sortSections([
    { type: 'lab', groupNumber: 1 }, { type: 'tutorial', groupNumber: 2 }, { type: 'lecture', groupNumber: 1 }, { type: 'tutorial', groupNumber: 1 },
  ]);
  assert.deepEqual(sorted.map((s) => `${s.type}${s.groupNumber}`), ['lecture1', 'tutorial1', 'tutorial2', 'lab1']);
});

test('isTermEnded: open until termEnd, ended right after it', () => {
  const term = { termEnd: '2026-01-31T00:00:00Z' };
  assert.equal(isTermEnded(term, new Date('2026-01-31T00:00:00Z')), false);
  assert.equal(isTermEnded(term, new Date('2026-01-31T00:00:01Z')), true);
  assert.equal(isTermEnded(term, new Date('2025-12-01T00:00:00Z')), false);
  assert.equal(isTermEnded({}, new Date()), false); // no end date: never treated as ended
});
