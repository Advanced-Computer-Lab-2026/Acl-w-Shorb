// Sprint 3 B1, B2 (Bachleor.md): pure rules for bachelor cycles and topics.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../constants/index.js';
import {
  cycleStage, cycleDateProblems, cycleSettingProblems, titleKey, topicFieldProblems, cleanTopicValues,
  topicPermissions, topicChangeProblems, beforeRankingDeadline,
} from './bachelorRules.js';

const S = E.BACHELOR_CYCLE_STAGES;
const T = E.BACHELOR_TOPIC_STATUS;
const day = (n) => new Date(Date.UTC(2026, 11, 1 + n, 10));
const cycle = (over = {}) => ({
  opensAt: day(0), proposalDeadline: day(10), rankingDeadline: day(20), releaseAt: day(30), publishedAt: day(-1), release: {}, ...over,
});

test('B1 stage follows publish, the dates and the release', () => {
  assert.equal(cycleStage(cycle({ publishedAt: null }), day(5)), S.DRAFT);
  assert.equal(cycleStage(cycle(), day(-1)), S.UPCOMING);
  assert.equal(cycleStage(cycle(), day(0)), S.OPEN, 'open from the exact opening time');
  assert.equal(cycleStage(cycle(), day(10)), S.OPEN, 'the proposal deadline itself is still open');
  assert.equal(cycleStage(cycle(), new Date(day(10).getTime() + 1)), S.RANKING_ONLY);
  assert.equal(cycleStage(cycle(), day(20)), S.RANKING_ONLY);
  assert.equal(cycleStage(cycle(), day(25)), S.CLOSED);
  assert.equal(cycleStage(cycle(), day(40)), S.CLOSED, 'stays closed after releaseAt until the release has run');
  assert.equal(cycleStage(cycle({ release: { releasedAt: day(30) } }), day(31)), S.RELEASED);
  assert.equal(cycleStage(cycle({ publishedAt: null, release: { releasedAt: day(30) } }), day(31)), S.RELEASED);
  assert.ok(beforeRankingDeadline(S.RANKING_ONLY) && !beforeRankingDeadline(S.CLOSED) && !beforeRankingDeadline(S.RELEASED));
});

test('B1 dates must be in order and the release before the term starts', () => {
  assert.deepEqual(cycleDateProblems(cycle(), { termStart: day(40) }), []);
  assert.deepEqual(cycleDateProblems(cycle({ rankingDeadline: day(10) }), { termStart: day(40) }), [], 'ranking deadline may equal the proposal deadline');
  const fields = (over, termStart = day(40)) => cycleDateProblems(cycle(over), { termStart }).map((p) => p.field);
  assert.deepEqual(fields({ proposalDeadline: day(0) }), ['proposalDeadline']);
  assert.deepEqual(fields({ rankingDeadline: day(9) }), ['rankingDeadline']);
  assert.deepEqual(fields({ releaseAt: day(20) }), ['releaseAt']);
  assert.deepEqual(fields({}, day(30)), ['releaseAt'], 'release on the term start is too late');
  assert.deepEqual(fields({ opensAt: new Date('nope') }), ['opensAt']);
  assert.deepEqual(fields({ releaseAt: undefined }), ['releaseAt']);
});

test('B1 settings: 1-20 topics to rank, optional supervisor limit', () => {
  assert.deepEqual(cycleSettingProblems({ rankCount: 10, maxStudentsPerSupervisor: null }), []);
  assert.deepEqual(cycleSettingProblems({ rankCount: 10, maxStudentsPerSupervisor: 4 }), []);
  assert.equal(cycleSettingProblems({ rankCount: 0 }).length, 1);
  assert.equal(cycleSettingProblems({ rankCount: 2.5 }).length, 1);
  assert.equal(cycleSettingProblems({ rankCount: 10, maxStudentsPerSupervisor: 0 }).length, 1);
});

const goodTopic = () => ({
  title: 'Explainable fraud detection',
  description: 'Build and evaluate an explainable model that flags fraudulent card payments in near real time.',
  majors: ['CS'], supervisor: 'doc1', capacity: 1, type: 'research', location: 'guc_cairo', partner: '', skills: ['Python'], recommendedCourses: [],
});

test('B2 topic fields', () => {
  assert.deepEqual(topicFieldProblems(goodTopic()), []);
  const fields = (over) => topicFieldProblems({ ...goodTopic(), ...over }).map((p) => p.field);
  assert.deepEqual(fields({ title: 'abc' }), ['title']);
  assert.deepEqual(fields({ description: 'short' }), ['description']);
  assert.deepEqual(fields({ majors: [] }), ['majors']);
  assert.deepEqual(fields({ majors: ['UNDECLARED'] }), ['majors']);
  assert.deepEqual(fields({ supervisor: null }), ['supervisor']);
  assert.deepEqual(fields({ capacity: 6 }), ['capacity']);
  assert.deepEqual(fields({ capacity: 0 }), ['capacity']);
  assert.deepEqual(fields({ type: 'industry' }), ['partner'], 'industry needs a partner');
  assert.deepEqual(fields({ location: 'company' }), ['partner'], 'a company location needs a partner');
  assert.deepEqual(fields({ type: 'industry', partner: 'Valeo' }), []);
  assert.deepEqual(fields({ skills: Array.from({ length: 11 }, (_, i) => `s${i}`) }), ['skills']);
  assert.deepEqual(fields({ recommendedCourses: ['a', 'b', 'c', 'd', 'e', 'f'] }), ['recommendedCourses']);
  // A PATCH checks only the fields it saves.
  assert.deepEqual(topicFieldProblems({ ...goodTopic(), title: 'x' }, ['description']), []);
});

test('B2 cleaning and the duplicate-title key', () => {
  assert.equal(titleKey('  Explainable   Fraud  detection '), 'explainable fraud detection');
  const clean = cleanTopicValues({ title: '  A   title ', skills: 'Python, python ,  ML,', majors: ['cs', 'CS'] });
  assert.equal(clean.title, 'A title');
  assert.deepEqual(clean.skills, ['Python', 'python', 'ML']);
  assert.deepEqual(clean.majors, ['CS']);
});

const topic = (over = {}) => ({ status: T.OPEN, source: 'catalog', capacity: 2, ...over });

test('B2 before the ranking deadline everything can change', () => {
  const p = topicPermissions({ stage: S.OPEN, topic: topic() });
  assert.ok(p.editable.includes('title') && p.editable.includes('majors') && p.editable.includes('supervisor'));
  assert.equal(p.capacity, 'any');
  assert.deepEqual(p.statuses, [T.DRAFT], 'an unranked open topic can go back to draft');
  assert.ok(p.canWithdraw && !p.canRestore && !p.canDelete);
  assert.deepEqual(topicPermissions({ stage: S.OPEN, topic: topic(), ranked: 3 }).statuses, [], 'ranked: withdraw instead');
  const draft = topicPermissions({ stage: S.DRAFT, topic: topic({ status: T.DRAFT }) });
  assert.deepEqual(draft.statuses, [T.OPEN]);
  assert.ok(draft.canDelete);
  assert.ok(topicPermissions({ stage: S.OPEN, topic: topic({ status: T.WITHDRAWN }) }).canRestore);
});

test('B2 between the ranking deadline and release only safe changes are allowed', () => {
  const p = topicPermissions({ stage: S.CLOSED, topic: topic() });
  ['title', 'supervisor', 'majors', 'type', 'location'].forEach((f) => assert.ok(!p.editable.includes(f), f));
  ['description', 'skills', 'partner', 'recommendedCourses', 'capacity', 'coSupervisor'].forEach((f) => assert.ok(p.editable.includes(f), f));
  assert.equal(p.capacity, 'raise');
  assert.ok(!p.canWithdraw && !p.canRestore);
  assert.deepEqual(topicPermissions({ stage: S.CLOSED, topic: topic({ status: T.DRAFT }) }).statuses, [T.OPEN], 'a new topic can still be opened');
  assert.deepEqual(topicChangeProblems(p, topic(), { capacity: 1 }).map((x) => x.field), ['capacity']);
  assert.deepEqual(topicChangeProblems(p, topic(), { capacity: 3, description: 'x' }), []);
  assert.deepEqual(topicChangeProblems(p, topic(), { title: 'New' }).map((x) => x.field), ['title']);
  assert.deepEqual(topicChangeProblems(p, topic(), { status: T.DRAFT }).map((x) => x.field), ['status']);
});

test('B9 an inactive supervisor can always be replaced', () => {
  assert.ok(topicPermissions({ stage: S.CLOSED, topic: topic(), supervisorInactive: true }).editable.includes('supervisor'));
  assert.ok(topicPermissions({ stage: S.RELEASED, topic: topic(), supervisorInactive: true }).editable.includes('supervisor'));
});

test('B2 after release: capacity not below the assigned students, withdraw only when nobody is assigned', () => {
  const p = topicPermissions({ stage: S.RELEASED, topic: topic(), assignedCount: 2 });
  assert.equal(p.capacity, 'not_below_assigned');
  assert.ok(!p.canWithdraw);
  assert.ok(topicPermissions({ stage: S.RELEASED, topic: topic(), assignedCount: 0 }).canWithdraw);
  assert.deepEqual(topicChangeProblems(p, topic(), { capacity: 1 }, { assignedCount: 2 }).map((x) => x.field), ['capacity']);
  assert.deepEqual(topicChangeProblems(p, topic({ capacity: 4 }), { capacity: 2 }, { assignedCount: 2 }), []);
  assert.ok(!topicPermissions({ stage: S.RELEASED, topic: topic({ status: T.DRAFT }) }).canDelete);
});

test('B5 proposal topics keep their one student and major and leave only by revoke', () => {
  const p = topicPermissions({ stage: S.OPEN, topic: topic({ source: 'proposal', capacity: 1 }) });
  assert.ok(!p.editable.includes('majors') && !p.editable.includes('capacity'));
  assert.ok(p.editable.includes('title'));
  assert.ok(!p.canWithdraw && !p.canDelete);
  assert.deepEqual(p.statuses, []);
});

test('B2 withdrawn topics are read-only', () => {
  const p = topicPermissions({ stage: S.OPEN, topic: topic({ status: T.WITHDRAWN }) });
  assert.deepEqual(p.editable, []);
  assert.ok(!p.canWithdraw);
});
