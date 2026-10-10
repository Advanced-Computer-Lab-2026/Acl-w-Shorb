import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseTime, normalizeDay, parseMeetings, parseCapacity, normalizeEligibleGroups, missingComponents,
  nextGroupNumbers, findResourceConflicts, findTimetableClashes, sectionLabel, sortSections, instructorKey,
  effectiveInstructor, requiredMeetingCount, meetingCountProblem, isTermEnded,
  personNameKey, matchInstructor, instructorProblems, instructorKindFor, instructorKindProblem,
  isTutorialOnlyCourse, tutorialOnlyProblem,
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

test('normalizeDay and parseMeetings reject Friday', () => {
  assert.equal(normalizeDay('FRI'), null);
  assert.equal(normalizeDay('Friday'), null);
  assert.throws(
    () => parseMeetings([{ day: 'Fri', startTime: '10:00', endTime: '11:30', room: 'C3.104' }]),
    { status: 400 },
  );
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

test('effectiveInstructor: own instructor wins; a sole doctor teaches lecture groups only', () => {
  const doctor = { instructorId: 'd1', kind: 'doctor', fullName: 'Dr. Lecturer', email: 'lect@guc.edu.eg' };
  const ta = { instructorId: 't1', kind: 'ta', fullName: 'TA One', email: 'ta1@guc.edu.eg' };
  assert.equal(effectiveInstructor({ type: 'tutorial', instructor: ta }, [doctor]), ta);
  assert.equal(effectiveInstructor({ type: 'lecture' }, [doctor, ta]), doctor); // a TA never lectures
  assert.equal(effectiveInstructor({ type: 'tutorial' }, [doctor, ta]), undefined);
  assert.equal(effectiveInstructor({ type: 'lecture' }, [doctor, { ...doctor, instructorId: 'd2', email: 'd2@guc.edu.eg' }]), undefined);
  assert.equal(effectiveInstructor({ type: 'lecture' }, [ta]), undefined);
  // Legacy offerings (instructors without a kind) keep the old rule: a sole instructor lectures.
  const legacy = { fullName: 'Dr. Old' };
  assert.equal(effectiveInstructor({ type: 'lecture' }, [legacy]), legacy);
});

test('the same doctor or TA cannot teach two overlapping slots, even in different courses', () => {
  const ta = { instructorId: 't1', kind: 'ta', fullName: 'Eng. Hana Tarek', email: 'hana.tarek@guc.edu.eg' };
  const conflicts = findResourceConflicts(
    [{ id: 'new', label: 'CSEN 401 Tutorial 1', meetings: [meeting('SUN', 600, 690, 'C7.201')], instructor: ta }],
    [{ id: 'other', label: 'CSEN 301 Tutorial 4', meetings: [meeting('SUN', 645, 735, 'C3.104')], instructor: { ...ta } }],
  );
  assert.deepEqual(conflicts.map((c) => c.type), ['instructor']);
  assert.match(conflicts[0].message, /Eng\. Hana Tarek already teaches CSEN 301 Tutorial 4/);
  // Back to back is fine.
  assert.deepEqual(findResourceConflicts(
    [slot('new', [meeting('SUN', 600, 690, 'A')], { instructor: ta })],
    [slot('other', [meeting('SUN', 690, 780, 'B')], { instructor: ta })],
  ), []);
});

test('instructorKindFor / instructorKindProblem: doctors teach lectures, TAs teach tutorials and labs', () => {
  assert.equal(instructorKindFor('lecture'), 'doctor');
  assert.equal(instructorKindFor('tutorial'), 'ta');
  assert.equal(instructorKindFor('lab'), 'ta');
  const doctor = { kind: 'doctor', fullName: 'Dr. A' };
  const ta = { kind: 'ta', fullName: 'Eng. B' };
  assert.equal(instructorKindProblem('lecture', doctor), null);
  assert.equal(instructorKindProblem('tutorial', ta), null);
  assert.equal(instructorKindProblem('lab', ta), null);
  assert.equal(instructorKindProblem('lecture', ta), 'Eng. B is not a doctor; lectures must be taught by a doctor');
  assert.equal(instructorKindProblem('tutorial', doctor), 'Dr. A is not a TA; tutorials must be taught by a TA');
  assert.match(instructorKindProblem('lab', doctor), /labs must be taught by a TA/);
});

test('parallel tutorials without their own instructor do not clash; two lectures of a sole doctor do', () => {
  const offeringInstructors = [{ instructorId: 'd1', kind: 'doctor', fullName: 'Dr. Lecturer', email: 'lect@guc.edu.eg' }];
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

test('personNameKey ignores titles, case and spacing, but not names that start like a title', () => {
  assert.equal(personNameKey('Dr Karim ahmed'), 'karim ahmed');
  assert.equal(personNameKey('  Dr.  Karim   AHMED '), 'karim ahmed');
  assert.equal(personNameKey('Assoc. Prof. Dr. Karim Ahmed'), 'karim ahmed');
  assert.equal(personNameKey('Drake Bell'), 'drake bell');
  assert.equal(personNameKey('Dr.'), 'dr.'); // only a title: kept rather than emptied
});

test('instructorKey: the email identifies an instructor; titles do not matter for name-only records', () => {
  assert.equal(instructorKey({ fullName: 'Karim Ahmed', email: ' K.Ahmed@guc.edu.eg ' }), 'email:k.ahmed@guc.edu.eg');
  assert.equal(instructorKey({ fullName: 'Dr Karim ahmed' }), instructorKey({ fullName: 'Karim Ahmed' }));
  const twoKarims = findResourceConflicts(
    [slot('new', [meeting('MON', 600, 690, 'A')], { instructor: { fullName: 'Karim Ahmed', email: 'k1@guc.edu.eg' } })],
    [slot('a', [meeting('MON', 600, 690, 'B')], { instructor: { fullName: 'Karim Ahmed', email: 'k2@guc.edu.eg' } })],
  );
  assert.deepEqual(twoKarims, []); // same name, different emails = different people
});

test('matchInstructor finds the offering instructor by email, or by an unambiguous name', () => {
  const list = [
    { fullName: 'Karim Ahmed', email: 'k1@guc.edu.eg' },
    { fullName: 'Mona Hassan', email: 'mona@guc.edu.eg' },
    { fullName: 'Mona Hassan', email: 'mona2@guc.edu.eg' },
  ];
  assert.equal(matchInstructor(list, { email: 'K1@guc.edu.eg' }), list[0]);
  assert.equal(matchInstructor(list, { fullName: 'Dr Karim ahmed' }), list[0]);
  assert.equal(matchInstructor(list, { fullName: 'Mona Hassan' }), null); // two people with that name
  assert.equal(matchInstructor(list, { email: 'someone@guc.edu.eg' }), null);
});

test('instructorProblems: publishing needs doctors / TAs, slots taught by them, and the right kind per slot', () => {
  const doctor = { instructorId: 'd1', kind: 'doctor', fullName: 'Dr. Karim Ahmed', email: 'k1@guc.edu.eg' };
  const ta = { instructorId: 't1', kind: 'ta', fullName: 'Eng. Hana Tarek', email: 'hana@guc.edu.eg' };
  const lecture = { type: 'lecture', groupNumber: 1, meetings: [] };
  const tutorial = { type: 'tutorial', groupNumber: 3, meetings: [] };
  assert.deepEqual(instructorProblems('CSEN 401', [], [lecture]), ['CSEN 401 has no instructors; add at least one', 'CSEN 401 Lecture 1 has no instructor']);
  assert.deepEqual(instructorProblems('CSEN 401', [doctor, ta], [{ ...lecture, instructor: doctor }, { ...tutorial, instructor: ta }]), []);
  // Older offerings named staff accounts (advisors) or free text: they must be replaced.
  assert.deepEqual(
    instructorProblems('CSEN 401', [{ user: 'u1', fullName: 'Dr. Mona Hassan', email: 'mona.hassan@guc.edu.eg' }], []),
    ['Instructor Dr. Mona Hassan is not a doctor or TA; replace them with one'],
  );
  assert.deepEqual(
    instructorProblems('CSEN 401', [doctor], [{ ...tutorial, instructor: { fullName: 'Some TA' } }]),
    ["CSEN 401 Tutorial 3 is taught by Some TA, who is not one of the offering's instructors"],
  );
  assert.deepEqual(
    instructorProblems('CSEN 401', [doctor, ta], [{ ...lecture, instructor: ta }, { ...tutorial, instructor: doctor }]),
    [
      'CSEN 401 Lecture 1: Eng. Hana Tarek is not a doctor; lectures must be taught by a doctor',
      'CSEN 401 Tutorial 3: Dr. Karim Ahmed is not a TA; tutorials must be taught by a TA',
    ],
  );
});

test('matchInstructor prefers the instructor record', () => {
  const list = [
    { instructorId: 'd1', kind: 'doctor', fullName: 'Dr. A', email: 'a@guc.edu.eg' },
    { instructorId: 't1', kind: 'ta', fullName: 'Eng. B', email: 'b@guc.edu.eg' },
  ];
  assert.equal(matchInstructor(list, { instructorId: 't1' }), list[1]);
  assert.equal(matchInstructor(list, { instructorId: 'x9' }), null);
});

test('English and German courses are tutorial-only', () => {
  const german = { code: 'DE 101', discipline: 'german', contactHours: { lecture: 0, tutorial: 4, lab: 0 } };
  const oldGerman = { code: 'DE 101', discipline: 'german', contactHours: { lecture: 4, tutorial: 0, lab: 0 } };
  const english = { code: 'AS 102', discipline: 'english', contactHours: { lecture: 0, tutorial: 2, lab: 0 } };
  const math = { code: 'MATH 103', discipline: 'math', contactHours: { lecture: 4, tutorial: 4, lab: 0 } };
  assert.equal(isTutorialOnlyCourse(german), true);
  assert.equal(isTutorialOnlyCourse(english), true);
  assert.equal(isTutorialOnlyCourse(math), false);

  assert.equal(tutorialOnlyProblem(german), null);
  assert.equal(tutorialOnlyProblem(math), null);
  assert.match(tutorialOnlyProblem(oldGerman), /DE 101 is an English \/ German course, which is taught in tutorials only/);

  const twoMeetings = [meeting('SAT', 495, 585), meeting('MON', 495, 585)];
  assert.equal(meetingCountProblem(german, { type: 'tutorial', groupNumber: 1, meetings: twoMeetings }), null);
  assert.match(meetingCountProblem(german, { type: 'lecture', groupNumber: 1, meetings: twoMeetings }), /only has tutorial groups \(no lectures\)/);
  assert.match(meetingCountProblem(oldGerman, { type: 'lecture', groupNumber: 1, meetings: twoMeetings }), /only has tutorial groups/);
  assert.deepEqual(missingComponents(english, []), ['tutorial']);
});

test('meetings must fit inside the teaching day, 08:15-17:15', () => {
  const meeting = (startTime, endTime) => [{ day: 'SAT', startTime, endTime, room: 'C7.101' }];
  assert.equal(parseMeetings(meeting('08:15', '09:45'))[0].startMinute, 495);
  assert.equal(parseMeetings(meeting('15:45', '17:15'))[0].endMinute, 1035);
  assert.throws(() => parseMeetings(meeting('17:30', '19:00')), /start at 08:15 or later and end by 17:15/);
  assert.throws(() => parseMeetings(meeting('17:15', '18:00')), /end by 17:15/);
  assert.throws(() => parseMeetings(meeting('07:00', '08:30')), /start at 08:15 or later/);
  assert.throws(() => parseMeetings(meeting('16:00', '17:30')), /end by 17:15/);
});

