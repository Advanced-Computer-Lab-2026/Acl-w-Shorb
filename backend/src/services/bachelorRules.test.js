// Sprint 3 B1, B2 (Bachleor.md): pure rules for bachelor cycles and topics.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../constants/index.js';
import {
  cycleStage, cycleDateProblems, cycleSettingProblems, titleKey, topicFieldProblems, cleanTopicValues,
  topicPermissions, topicChangeProblems, beforeRankingDeadline, studentCanSeeTopic, studentTopicsVisible, courseStanding, cycleTermId,
  proposalsOpen, rankingOpen, rankableForStudent, requiredRankCount, rankingProblems, proposalFieldProblems, acceptProblem, releaseProblem,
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

test('B4 students see open topics of their major; a proposal topic only by its author', () => {
  const student = { _id: 's1', major: 'CS' };
  const t = (over) => ({ status: 'open', majors: ['CS'], source: 'catalog', ...over });
  assert.ok(studentCanSeeTopic(t(), student));
  assert.ok(!studentCanSeeTopic(t({ status: 'draft' }), student));
  assert.ok(!studentCanSeeTopic(t({ status: 'withdrawn' }), student));
  assert.ok(!studentCanSeeTopic(t({ majors: ['DMET'] }), student));
  assert.ok(studentCanSeeTopic(t({ majors: ['CS', 'DMET'] }), student));
  assert.ok(!studentCanSeeTopic(t({ source: 'proposal', reservedFor: 's2' }), student), 'someone else\'s proposal is hidden');
  assert.ok(studentCanSeeTopic(t({ source: 'proposal', reservedFor: 's1' }), student), 'the author sees their own');
  assert.ok(!studentTopicsVisible(S.UPCOMING) && !studentTopicsVisible(S.DRAFT) && studentTopicsVisible(S.OPEN) && studentTopicsVisible(S.CLOSED));
});

test('B4 the student\'s grade in a recommended course', () => {
  const a = (result, numeric, letter, academicYear = '2024/2025', season = 'winter', attemptType = 'regular') => ({
    result, grade: { numeric, letter }, academicYear, season, attemptType,
  });
  assert.deepEqual(courseStanding([]), { status: 'not_taken', letter: null, numeric: null });
  assert.equal(courseStanding([a('failed', 5, 'F'), a('passed', 3.3, 'C-', '2024/2025', 'winter', 'first_makeup')]).letter, 'C-');
  assert.equal(courseStanding([a('passed', 2.3, 'B-'), a('passed', 1.3, 'A-', '2025/2026')]).letter, 'A-', 'best grade wins');
  assert.equal(courseStanding([a('in_progress')]).status, 'in_progress');
  const failed = courseStanding([a('failed', 5, 'F'), a('unattended', undefined, 'U', '2025/2026')]);
  assert.deepEqual([failed.status, failed.letter], ['failed', 'U'], 'latest concluded attempt');
});

test('B1 the term id of a cycle, populated or not (regression: eligibility compared an id with a populated term)', () => {
  assert.equal(cycleTermId({ term: 't1' }), 't1');
  assert.equal(cycleTermId({ term: { _id: 't1', name: 'Spring 2026/2027' } }), 't1');
  assert.equal(cycleTermId(null), null);
});

test('B5/B6 windows: proposals only while Open, ranking until the ranking deadline', () => {
  assert.ok(proposalsOpen(S.OPEN) && !proposalsOpen(S.RANKING_ONLY) && !proposalsOpen(S.UPCOMING));
  assert.ok(rankingOpen(S.OPEN) && rankingOpen(S.RANKING_ONLY) && !rankingOpen(S.CLOSED) && !rankingOpen(S.UPCOMING) && !rankingOpen(S.RELEASED));
});

test('B6 rankable topics and ranking problems', () => {
  const student = { major: 'CS' };
  assert.ok(rankableForStudent({ status: 'open', majors: ['CS'], source: 'catalog' }, student));
  assert.ok(!rankableForStudent({ status: 'open', majors: ['CS'], source: 'proposal' }, student), 'reserved topics are never ranked');
  assert.ok(!rankableForStudent({ status: 'draft', majors: ['CS'], source: 'catalog' }, student));
  assert.ok(!rankableForStudent({ status: 'open', majors: ['DMET'], source: 'catalog' }, student));
  assert.equal(requiredRankCount(10, 4), 4);
  assert.equal(requiredRankCount(10, 15), 10);
  const rankableIds = new Set(['a', 'b', 'c', 'd']);
  assert.deepEqual(rankingProblems(['a', 'b'], { rankableIds, rankCount: 10 }), [], 'partial is fine');
  assert.deepEqual(rankingProblems([], { rankableIds, rankCount: 10 }), [], 'empty clears');
  assert.equal(rankingProblems(['a', 'a'], { rankableIds, rankCount: 10 }).length, 1);
  assert.equal(rankingProblems(['a', 'b', 'c'], { rankableIds, rankCount: 2 }).length, 1, 'over the limit');
  assert.match(rankingProblems(['a', 'x'], { rankableIds, rankCount: 10 })[0], /no longer open/);
  assert.equal(rankingProblems('a', { rankableIds, rankCount: 10 }).length, 1);
});

test('B5 proposal fields and accept rules', () => {
  const good = {
    title: 'Arabic speech to text', description: 'Caption recorded lectures automatically in Egyptian Arabic and English, with speaker turns.',
    supervisor: 'd1', type: 'research', location: 'guc_cairo', partner: '', skills: ['Python'], motivation: 'x'.repeat(120),
  };
  assert.deepEqual(proposalFieldProblems(good), []);
  assert.deepEqual(proposalFieldProblems({ ...good, motivation: 'short' }).map((p) => p.field), ['motivation']);
  assert.deepEqual(proposalFieldProblems({ ...good, type: 'industry' }).map((p) => p.field), ['partner']);
  assert.deepEqual(proposalFieldProblems({ ...good, title: 'ab' }, ['title']).map((p) => p.field), ['title']);
  const ok = { stage: S.OPEN, eligible: true, supervisorActive: true, supervisorLoad: 1, maxStudentsPerSupervisor: null };
  assert.equal(acceptProblem(ok), null);
  assert.equal(acceptProblem({ ...ok, stage: S.CLOSED }), null, 'decisions are not blocked by the deadlines');
  assert.match(acceptProblem({ ...ok, stage: S.RELEASED }), /released/);
  assert.match(acceptProblem({ ...ok, eligible: false }), /no longer takes part/);
  assert.match(acceptProblem({ ...ok, supervisorActive: false }), /no longer active/);
  assert.match(acceptProblem({ ...ok, maxStudentsPerSupervisor: 1 }), /already has 1 of 1/);
  assert.equal(acceptProblem({ ...ok, maxStudentsPerSupervisor: 2 }), null);
});

test('B7 when a release may run', () => {
  const published = { publishedAt: day(-1), releaseAt: day(30) };
  assert.equal(releaseProblem({ cycle: published, stage: S.CLOSED }), null, 'Release now after the ranking deadline');
  assert.match(releaseProblem({ cycle: published, stage: S.RANKING_ONLY }), /after the ranking deadline/);
  assert.match(releaseProblem({ cycle: published, stage: S.RELEASED }), /already been released/);
  assert.match(releaseProblem({ cycle: { ...published, publishedAt: null }, stage: S.DRAFT }), /Publish/);
  assert.match(releaseProblem({ cycle: published, stage: S.CLOSED, pendingProposals: 2 }), /2 topic proposals are still waiting/);
  assert.match(releaseProblem({ cycle: published, stage: S.CLOSED, auto: true, now: day(20) }), /has not come yet/, 'the job waits for releaseAt');
  assert.equal(releaseProblem({ cycle: published, stage: S.CLOSED, auto: true, now: day(31) }), null);
});
