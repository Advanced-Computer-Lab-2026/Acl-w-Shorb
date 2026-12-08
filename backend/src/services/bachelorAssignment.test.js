// Sprint 3 B7 (Bachleor.md): the assignment rules, one test per rule.
import test from 'node:test';
import assert from 'node:assert/strict';
import { assignTopics, assignmentStats, compareStudents, matchText } from './bachelorAssignment.js';

const student = (sid, over = {}) => ({ id: sid, studentId: sid, major: 'CS', gpa: 2.0, passedHours: 100, ...over });
const topic = (tid, over = {}) => ({ id: tid, title: tid, majors: ['CS'], capacity: 1, supervisor: `sup-${tid}`, source: 'catalog', firstChoiceCount: 0, ...over });
const byStudent = (result) => Object.fromEntries(result.assignments.map((a) => [a.student, a]));

test('priority: lower GPA first, then more passed hours, then the lower student ID; no GPA last', () => {
  const list = [
    student('61-9', { gpa: null }), student('61-5', { gpa: 2.0, passedHours: 90 }), student('61-4', { gpa: 2.0, passedHours: 100 }),
    student('61-3', { gpa: 2.0, passedHours: 100 }), student('61-1', { gpa: 1.3 }),
  ].sort(compareStudents);
  assert.deepEqual(list.map((s) => s.studentId), ['61-1', '61-3', '61-4', '61-5', '61-9']);
});

test('ranked pass: the better GPA gets the contested topic, the other gets their next choice', () => {
  const r = byStudent(assignTopics({
    students: [student('b', { gpa: 2.3 }), student('a', { gpa: 1.7 })],
    topics: [topic('T1'), topic('T2')],
    rankings: new Map([['a', ['T1', 'T2']], ['b', ['T1', 'T2']]]),
  }));
  assert.deepEqual([r.a.topic, r.a.matchType, r.a.rankReceived], ['T1', 'ranked', 1]);
  assert.deepEqual([r.b.topic, r.b.matchType, r.b.rankReceived], ['T2', 'ranked', 2]);
  assert.equal(r.b.gpaUsed, 2.3);
  assert.deepEqual(r.b.rankingSnapshot, ['T1', 'T2']);
});

test('ties on GPA and hours go to the lower student ID (the seeded Amr / Basma case)', () => {
  const r = byStudent(assignTopics({
    students: [student('61-3103'), student('61-3102')],
    topics: [topic('Fraud'), topic('Bus', { capacity: 3 })],
    rankings: new Map([['61-3102', ['Fraud', 'Bus']], ['61-3103', ['Fraud', 'Bus']]]),
  }));
  assert.equal(r['61-3102'].topic, 'Fraud');
  assert.equal(r['61-3103'].topic, 'Bus');
});

test('capacity: a topic with 2 seats takes two students', () => {
  const r = byStudent(assignTopics({
    students: [student('a', { gpa: 1 }), student('b', { gpa: 2 }), student('c', { gpa: 3 })],
    topics: [topic('T1', { capacity: 2 }), topic('T2')],
    rankings: new Map([['a', ['T1']], ['b', ['T1']], ['c', ['T1', 'T2']]]),
  }));
  assert.deepEqual([r.a.topic, r.b.topic, r.c.topic], ['T1', 'T1', 'T2']);
});

test('proposals first: reserved for its author, even ahead of better GPAs, never given to others', () => {
  const r = byStudent(assignTopics({
    students: [student('best', { gpa: 0.7 }), student('author', { gpa: 3.5 })],
    topics: [topic('Own', { source: 'proposal', reservedFor: 'author' }), topic('T1')],
    rankings: new Map([['best', ['Own', 'T1']], ['author', ['T1']]]),
    proposals: [{ student: 'author', topic: 'Own' }],
  }));
  assert.deepEqual([r.author.topic, r.author.matchType], ['Own', 'proposal']);
  assert.deepEqual([r.best.topic, r.best.rankReceived], ['T1', 2], 'the reserved topic is skipped in the ranking');
});

test('majors: a topic is never given to a student of another major', () => {
  const r = byStudent(assignTopics({
    students: [student('cs', { gpa: 1 }), student('dm', { major: 'DMET', gpa: 2 })],
    topics: [topic('CSonly'), topic('Both', { majors: ['CS', 'DMET'] })],
    rankings: new Map([['dm', ['CSonly', 'Both']]]),
  }));
  assert.equal(r.dm.topic, 'Both');
  assert.equal(r.dm.rankReceived, 2);
});

test('supervisor limit: a supervisor never gets more students than allowed', () => {
  const r = byStudent(assignTopics({
    students: [student('a', { gpa: 1 }), student('b', { gpa: 2 })],
    topics: [topic('T1', { supervisor: 'dr' }), topic('T2', { supervisor: 'dr' }), topic('T3', { supervisor: 'other' })],
    rankings: new Map([['a', ['T1']], ['b', ['T2', 'T3']]]),
    maxStudentsPerSupervisor: 1,
  }));
  assert.equal(r.a.topic, 'T1');
  assert.deepEqual([r.b.topic, r.b.rankReceived], ['T3', 2]);
});

test('no-preference pass: rankers before non-rankers; most free seats, then fewer first picks, then title', () => {
  const r = byStudent(assignTopics({
    students: [student('never', { gpa: 0.7 }), student('ranker', { gpa: 3.0 })],
    topics: [topic('Full'), topic('Big', { capacity: 3 }), topic('Small')],
    rankings: new Map([['ranker', ['Full']], ['x', []]]),
    proposals: [],
  }));
  // 'ranker' loses nothing here (Full is free), so make Full taken first:
  assert.equal(r.ranker.topic, 'Full');
  const r2 = byStudent(assignTopics({
    students: [student('top', { gpa: 0.7 }), student('never', { gpa: 1.0 }), student('ranker', { gpa: 3.0 })],
    topics: [topic('Full'), topic('A', { capacity: 2, firstChoiceCount: 5 }), topic('B', { capacity: 2, firstChoiceCount: 1 }), topic('C', { capacity: 2, firstChoiceCount: 1 })],
    rankings: new Map([['top', ['Full']], ['ranker', ['Full']]]),
  }));
  assert.deepEqual([r2.ranker.topic, r2.ranker.matchType], ['B', 'no_preference'], 'a ranker goes before the better-GPA non-ranker; B: fewer first picks than A, title before C');
  assert.deepEqual([r2.never.topic, r2.never.matchType], ['C', 'no_preference'], 'B now has 1 seat, so A or C (2 seats) win; C has fewer first picks');
});

test('unassigned when no seats are left in the major', () => {
  const r = assignTopics({
    students: [student('a', { gpa: 1 }), student('b', { gpa: 2 })],
    topics: [topic('Only')],
    rankings: new Map([['a', ['Only']], ['b', ['Only']]]),
  });
  const b = byStudent(r).b;
  assert.equal(b.topic, null);
  assert.equal(r.stats.unassigned, 1);
});

test('the same inputs always give the same result (order of inputs does not matter)', () => {
  const students = [student('a', { gpa: 2 }), student('b', { gpa: 2 }), student('c', { gpa: 1.5 }), student('d', { gpa: null })];
  const topics = [topic('T1', { capacity: 2 }), topic('T2'), topic('T3')];
  const rankings = new Map([['a', ['T2', 'T1']], ['b', ['T2']], ['c', ['T2', 'T3']]]);
  const one = assignTopics({ students, topics, rankings });
  const two = assignTopics({ students: [...students].reverse(), topics: [...topics].reverse(), rankings });
  const key = (res) => res.assignments.map((x) => `${x.student}:${x.topic}:${x.matchType}:${x.rankReceived}`).sort().join('|');
  assert.equal(key(one), key(two));
});

test('stats and the student-facing match text', () => {
  const assignments = [
    { student: 'a', topic: 'T1', matchType: 'ranked', rankReceived: 1 },
    { student: 'b', topic: 'T2', matchType: 'ranked', rankReceived: 3 },
    { student: 'c', topic: 'T3', matchType: 'proposal' },
    { student: 'd', topic: 'T1', matchType: 'no_preference', rankingSnapshot: ['x'] },
    { student: 'e', topic: null, matchType: 'no_preference' },
  ];
  const stats = assignmentStats(assignments, [topic('T1', { supervisor: 's1' }), topic('T2', { supervisor: 's1' }), topic('T3', { supervisor: 's2' })]);
  assert.deepEqual([stats.assigned, stats.unassigned, stats.firstChoice, stats.topThree, stats.proposal, stats.noPreference], [4, 1, 1, 2, 1, 1]);
  assert.deepEqual(stats.byTopic, { T1: 2, T2: 1, T3: 1 });
  assert.deepEqual(stats.bySupervisor, { s1: 3, s2: 1 });
  assert.equal(matchText(assignments[0]), 'Your first choice.');
  assert.equal(matchText(assignments[1]), 'Your choice number 3.');
  assert.equal(matchText(assignments[2]), 'Your accepted proposal.');
  assert.match(matchText(assignments[3]), /ranked were full/);
  assert.match(matchText({ topic: 'x', matchType: 'no_preference', rankingSnapshot: [] }), /did not rank/);
  assert.match(matchText(assignments[4]), /Coordinator will assign/);
  assert.equal(matchText(assignments[0], { third: true }), 'Their first choice.', 'staff see it in the third person');
  assert.match(matchText({ topic: 'x', matchType: 'no_preference', rankingSnapshot: [] }, { third: true }), /they did not rank/);
});
