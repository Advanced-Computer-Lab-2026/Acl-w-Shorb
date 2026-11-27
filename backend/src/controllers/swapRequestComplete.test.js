// Req 37 — POST /api/swap-requests/:id/complete.
// Run from the backend/ folder: node --test src/controllers/swapRequestComplete.test.js
// Fixtures are tracked in swapRequestTestUtils.js and deleted by _id only.
import 'dotenv/config';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

import app from '../app.js';
import * as E from '../constants/index.js';
import { buildCourseSignature } from '../models/_shared.js';
import { AcademicTerm, Schedule, Section, SwapRequest } from '../models/index.js';
import {
  RUN, api, tokenFor, connectDb, disconnectDb, cleanupFixtures,
  startTestServer, stopTestServer,
  makeTerm, makeStudent, makeCourse, makeGroup, makeOffering, makeSection,
  itemFor, makeSchedule, makeRequest, inHours,
} from './swapRequestTestUtils.js';

const fx = {};
fx.failureSections = [];
let failureScenarioNumber = 0;

async function makeRandomTerm(season) {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const year = 4000 + Math.floor(Math.random() * 5000);
    try {
      return await makeTerm({
        academicYear: `${year}/${year + 1}`,
        season,
        isCurrent: false,
      });
    } catch (error) {
      if (error?.code !== 11000) throw error;
    }
  }
  throw new Error('Could not create a unique random test term.');
}

async function makeRandomCourse(n) {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const code = `FQ ${500 + Math.floor(Math.random() * 9000)}`;
    try {
      return await makeCourse(code, n);
    } catch (error) {
      if (error?.code !== 11000) throw error;
    }
  }
  throw new Error('Could not create a unique random test course.');
}

before(async () => {
  if (!process.env.MONGO_URI) {
    throw new Error('MONGO_URI is not set — run these tests from the backend/ folder with a backend/.env.');
  }
  if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET is not set (see backend/.env.example).');
  await connectDb();

  const year = 2200 + Math.floor(Math.random() * 700);
  fx.term = await makeTerm({
    academicYear: `${year}/${year + 1}`,
    season: E.SEASONS.WINTER,
    isCurrent: false,
  });

  fx.requester = await makeStudent(1);
  fx.completer = await makeStudent(2);
  fx.advisingStudent = await makeStudent(3, { studentType: E.STUDENT_TYPES.ADVISING });
  fx.gRequester = await makeGroup(fx.term, 201);
  fx.gCompleter = await makeGroup(fx.term, 202);

  const codeA = `RT ${700 + Math.floor(Math.random() * 200)}`;
  const codeB = `RS ${700 + Math.floor(Math.random() * 200)}`;
  fx.courseA = await makeCourse(codeA, 1);
  fx.courseB = await makeCourse(codeB, 2);
  fx.offeringA = await makeOffering(fx.term, fx.courseA);
  fx.offeringB = await makeOffering(fx.term, fx.courseB);
  fx.signature = buildCourseSignature([codeA, codeB]);

  const sectionSpecs = [
    ['requester', fx.offeringA, fx.courseA, E.COMPONENT_TYPES.LECTURE, 1, 510],
    ['requester', fx.offeringA, fx.courseA, E.COMPONENT_TYPES.TUTORIAL, 2, 570],
    ['requester', fx.offeringA, fx.courseA, E.COMPONENT_TYPES.LAB, 3, 630],
    ['requester', fx.offeringB, fx.courseB, E.COMPONENT_TYPES.LECTURE, 4, 690],
    ['requester', fx.offeringB, fx.courseB, E.COMPONENT_TYPES.TUTORIAL, 5, 750],
    ['requester', fx.offeringB, fx.courseB, E.COMPONENT_TYPES.LAB, 6, 810],
    ['completer', fx.offeringA, fx.courseA, E.COMPONENT_TYPES.LECTURE, 7, 540],
    ['completer', fx.offeringA, fx.courseA, E.COMPONENT_TYPES.TUTORIAL, 8, 600],
    ['completer', fx.offeringA, fx.courseA, E.COMPONENT_TYPES.LAB, 9, 660],
    ['completer', fx.offeringB, fx.courseB, E.COMPONENT_TYPES.LECTURE, 10, 720],
    ['completer', fx.offeringB, fx.courseB, E.COMPONENT_TYPES.TUTORIAL, 11, 780],
    ['completer', fx.offeringB, fx.courseB, E.COMPONENT_TYPES.LAB, 12, 840],
  ];
  fx.sections = [];
  for (const [owner, offering, course, type, groupNumber, startMinute] of sectionSpecs) {
    const section = await makeSection({
      offering,
      term: fx.term,
      course,
      type,
      groupNumber,
      day: owner === 'requester' ? 'SAT' : 'SUN',
      startMinute,
      endMinute: startMinute + 45,
      room: `R-${groupNumber}`,
      capacity: 30,
    });
    await Section.updateOne({ _id: section._id }, { $set: { assignedCount: groupNumber } });
    fx.sections.push(section);
    fx[`${owner}${type}${course === fx.courseA ? 'A' : 'B'}`] = section;
  }

  const requesterItems = [
    itemFor(fx.courseA, fx.offeringA, {
      lecture: fx.requesterlectureA._id,
      tutorial: fx.requestertutorialA._id,
      lab: fx.requesterlabA._id,
    }),
    itemFor(fx.courseB, fx.offeringB, {
      lecture: fx.requesterlectureB._id,
      tutorial: fx.requestertutorialB._id,
      lab: fx.requesterlabB._id,
    }),
  ];
  const completerItems = [
    itemFor(fx.courseA, fx.offeringA, {
      lecture: fx.completerlectureA._id,
      tutorial: fx.completertutorialA._id,
      lab: fx.completerlabA._id,
    }),
    itemFor(fx.courseB, fx.offeringB, {
      lecture: fx.completerlectureB._id,
      tutorial: fx.completertutorialB._id,
      lab: fx.completerlabB._id,
    }),
  ];
  fx.requesterSchedule = await makeSchedule(fx.requester, fx.term, {
    state: E.SCHEDULE_STATES.PROCESSED,
    standardGroup: fx.gRequester,
    items: requesterItems,
  });
  fx.completerSchedule = await makeSchedule(fx.completer, fx.term, {
    state: E.SCHEDULE_STATES.PROCESSED,
    standardGroup: fx.gCompleter,
    items: completerItems,
  });
  fx.request = await makeRequest({
    term: fx.term._id,
    requester: fx.requester._id,
    requesterStudentId: fx.requester.studentId,
    requesterSchedule: fx.requesterSchedule._id,
    currentGroup: fx.gRequester._id,
    desiredGroups: [fx.gCompleter._id],
    courseSignature: fx.signature,
    expiresAt: inHours(24),
  });

  fx.initialSections = await Section.find({ _id: { $in: fx.sections.map((section) => section._id) } });
  fx.initialCounts = new Map(fx.initialSections.map((section) => [String(section._id), section.assignedCount]));
  await startTestServer(app);
});

after(async () => {
  await Section.updateMany(
    { _id: { $in: [...fx.sections, ...fx.failureSections].map((section) => section._id) } },
    { $set: { assignedCount: 0 } },
  );
  await cleanupFixtures();
  await stopTestServer();
  await disconnectDb();
});

test('37: completes the swap and exchanges both groups and every section', async () => {
  const requesterBefore = await Schedule.findById(fx.requesterSchedule._id).lean();
  const completerBefore = await Schedule.findById(fx.completerSchedule._id).lean();
  const extraRequests = [];
  for (const [schedule, destination] of [[requesterBefore, fx.gCompleter], [completerBefore, fx.gRequester]]) {
    extraRequests.push(await makeRequest({
      term: fx.term._id,
      requester: schedule.student,
      requesterSchedule: schedule._id,
      currentGroup: schedule.standardGroup,
      desiredGroups: [destination._id],
      courseSignature: fx.signature,
      expiresAt: inHours(24),
    }));
  }

  const response = await api(`/swap-requests/${fx.request._id}/complete`, {
    token: tokenFor(fx.completer),
    method: 'POST',
  });

  assert.equal(response.status, 200);
  assert.equal(String(response.body.requestId), String(fx.request._id));
  assert.equal(response.body.status, E.SWAP_STATUS.COMPLETED);
  assert.ok(response.body.completedAt);
  assert.equal(String(response.body.newGroup._id), String(fx.gRequester._id));

  const requesterAfter = await Schedule.findById(fx.requesterSchedule._id).lean();
  const completerAfter = await Schedule.findById(fx.completerSchedule._id).lean();
  assert.equal(String(requesterAfter.standardGroup), String(completerBefore.standardGroup));
  assert.equal(String(completerAfter.standardGroup), String(requesterBefore.standardGroup));
  assert.deepEqual(requesterAfter.items, completerBefore.items);
  assert.deepEqual(completerAfter.items, requesterBefore.items);
  assert.equal(requesterAfter.courseSignature, fx.signature);
  assert.equal(completerAfter.courseSignature, fx.signature);

  const requestAfter = await SwapRequest.findById(fx.request._id).lean();
  assert.equal(requestAfter.status, E.SWAP_STATUS.COMPLETED);
  assert.equal(String(requestAfter.completedBy), String(fx.completer._id));
  assert.equal(String(requestAfter.completedBySchedule), String(fx.completerSchedule._id));
  assert.equal(String(requestAfter.completedWithGroup), String(fx.gCompleter._id));
  assert.ok(requestAfter.completedAt);

  const revoked = await SwapRequest.find({ _id: { $in: extraRequests.map((request) => request._id) } }).lean();
  assert.equal(revoked.length, 2);
  for (const request of revoked) {
    assert.equal(request.status, E.SWAP_STATUS.REVOKED);
    assert.deepEqual(request.revokedAt, requestAfter.completedAt);
    assert.equal(request.history.at(-1).to, E.SWAP_STATUS.REVOKED);
  }
  const history = await api('/swap-requests/mine?status=revoked', { token: tokenFor(fx.requester) });
  assert.equal(history.status, 200);
  assert.deepEqual(history.body.map((request) => request.requestId), [String(extraRequests[0]._id)]);

  const sectionsAfter = await Section.find({ _id: { $in: [...fx.initialCounts.keys()] } }).lean();
  for (const section of sectionsAfter) {
    assert.equal(section.assignedCount, fx.initialCounts.get(String(section._id)));
  }
});

test('37: advising student is rejected with 403', async () => {
  const response = await api(`/swap-requests/${fx.request._id}/complete`, {
    token: tokenFor(fx.advisingStudent),
    method: 'POST',
  });
  assert.equal(response.status, 403);
  assert.ok(response.body.message);
});

test('37: invalid request id is rejected with 400', async () => {
  const response = await api('/swap-requests/not-a-valid-id/complete', {
    token: tokenFor(fx.completer),
    method: 'POST',
  });
  assert.equal(response.status, 400);
  assert.ok(response.body.message);
});

async function makeFailureScenario(options = {}) {
  const n = ++failureScenarioNumber;
  const term = await makeRandomTerm(E.SEASONS.WINTER);
  const requesterTerm = options.differentTerm
    ? await makeRandomTerm(E.SEASONS.SPRING)
    : term;
  const requester = await makeStudent(100 + n * 2);
  const completer = await makeStudent(101 + n * 2);
  const requesterGroup = await makeGroup(term, 300 + n * 3);
  const completerGroup = await makeGroup(term, 301 + n * 3);
  const otherGroup = await makeGroup(term, 302 + n * 3);
  const course = await makeRandomCourse(n);
  const offering = await makeOffering(term, course);
  const requesterSection = await makeSection({
    offering, term, course, groupNumber: 1, day: 'SAT', startMinute: 510, endMinute: 555, room: `FQ-${n}-1`,
  });
  const completerSection = await makeSection({
    offering, term, course, groupNumber: 2, day: 'SUN', startMinute: 570, endMinute: 615, room: `FQ-${n}-2`,
  });
  await Section.updateOne({ _id: requesterSection._id }, { $set: { assignedCount: 4 } });
  await Section.updateOne({ _id: completerSection._id }, { $set: { assignedCount: 5 } });
  fx.failureSections.push(requesterSection, completerSection);

  const signature = buildCourseSignature([course.code]);
  const requesterSchedule = await makeSchedule(requester, requesterTerm, {
    state: options.requesterNotProcessed ? E.SCHEDULE_STATES.READY_FOR_REVIEW : E.SCHEDULE_STATES.PROCESSED,
    standardGroup: requesterGroup,
    items: [itemFor(course, offering, { lecture: requesterSection._id })],
  });
  const completerSchedule = await makeSchedule(completer, term, {
    state: options.completerNotProcessed ? E.SCHEDULE_STATES.READY_FOR_REVIEW : E.SCHEDULE_STATES.PROCESSED,
    standardGroup: completerGroup,
    items: [itemFor(course, offering, { lecture: completerSection._id })],
  });
  const requestOwner = options.ownRequest ? completer : requester;
  const requestSchedule = options.ownRequest ? completerSchedule : requesterSchedule;
  const requestCurrentGroup = options.ownRequest ? completerGroup : requesterGroup;
  const request = await makeRequest({
    term: term._id,
    requester: requestOwner._id,
    requesterStudentId: requestOwner.studentId,
    requesterSchedule: requestSchedule._id,
    currentGroup: requestCurrentGroup._id,
    desiredGroups: [options.notDesiredGroup ? otherGroup._id : completerGroup._id],
    courseSignature: options.differentSignature ? 'FQ 999' : signature,
    status: options.status ?? E.SWAP_STATUS.OPEN,
    expiresAt: options.expired ? inHours(-1) : inHours(24),
    completedAt: options.status === E.SWAP_STATUS.COMPLETED ? inHours(-1) : undefined,
    withdrawnAt: options.status === E.SWAP_STATUS.WITHDRAWN ? inHours(-1) : undefined,
  });

  const extraRequests = [];
  if (options.completerOwnOpenRequest) {
    extraRequests.push(await makeRequest({
      term: term._id,
      requester: completer._id,
      requesterStudentId: completer.studentId,
      requesterSchedule: completerSchedule._id,
      currentGroup: completerGroup._id,
      desiredGroups: [requesterGroup._id],
      courseSignature: signature,
      expiresAt: inHours(24),
    }));
  }
  if (options.deadlinePassed) {
    await AcademicTerm.updateOne({ _id: term._id }, { $set: { swapDeadline: new Date(Date.now() - 1) } });
  }

  return {
    term,
    requester,
    completer,
    request,
    requesterSchedule,
    completerSchedule,
    sections: [requesterSection, completerSection],
    requests: [request, ...extraRequests],
    schedules: [requesterSchedule, completerSchedule],
  };
}

async function assertFailure(options, expectedMessage) {
  const scenario = await makeFailureScenario(options);
  const before = {
    requests: await SwapRequest.find({ _id: { $in: scenario.requests.map((doc) => doc._id) } }).lean(),
    schedules: await Schedule.find({ _id: { $in: scenario.schedules.map((doc) => doc._id) } }).lean(),
    sections: await Section.find({ _id: { $in: scenario.sections.map((doc) => doc._id) } }).lean(),
  };

  const response = await api(`/swap-requests/${scenario.request._id}/complete`, {
    token: tokenFor(scenario.completer),
    method: 'POST',
  });
  assert.equal(response.status, 409);
  if (expectedMessage) assert.match(response.body.message, expectedMessage);

  const after = {
    requests: await SwapRequest.find({ _id: { $in: scenario.requests.map((doc) => doc._id) } }).lean(),
    schedules: await Schedule.find({ _id: { $in: scenario.schedules.map((doc) => doc._id) } }).lean(),
    sections: await Section.find({ _id: { $in: scenario.sections.map((doc) => doc._id) } }).lean(),
  };
  assert.deepEqual(after, before);
}

test('37: completion failures leave state unchanged', async (t) => {
  const cases = [
    ['completer not in desired groups', { notDesiredGroup: true }, /requested groups/i],
    ['different course signature', { differentSignature: true }, /matching subjects/i],
    ['different term', { differentTerm: true }, /requester.*schedule/i],
    ['requester schedule not processed', { requesterNotProcessed: true }, /requester.*schedule/i],
    ['completer schedule not processed', { completerNotProcessed: true }, /processed standard schedule/i],
    ['expired request', { expired: true }, /expired/i],
    ['swap deadline passed', { deadlinePassed: true }, /deadline/i],
    ['already completed', { status: E.SWAP_STATUS.COMPLETED }, /no longer open/i],
    ['already withdrawn', { status: E.SWAP_STATUS.WITHDRAWN }, /no longer open/i],
    ['own request', { ownRequest: true }, /own/i],
  ];

  for (const [name, options, message] of cases) {
    await t.test(name, () => assertFailure(options, message));
  }
});

test('37: a failed second schedule update rolls back the request and first schedule update', async () => {
  const scenario = await makeFailureScenario();
  const corruptedGroup = await makeGroup(scenario.term, 900 + failureScenarioNumber);
  await Schedule.updateOne(
    { _id: scenario.requesterSchedule._id },
    { $set: { standardGroup: corruptedGroup._id } },
  );

  const before = {
    request: await SwapRequest.findById(scenario.request._id).lean(),
    schedules: await Schedule.find({ _id: { $in: scenario.schedules.map((doc) => doc._id) } }).lean(),
  };
  const response = await api(`/swap-requests/${scenario.request._id}/complete`, {
    token: tokenFor(scenario.completer),
    method: 'POST',
  });
  assert.equal(response.status, 409);

  const after = {
    request: await SwapRequest.findById(scenario.request._id).lean(),
    schedules: await Schedule.find({ _id: { $in: scenario.schedules.map((doc) => doc._id) } }).lean(),
  };
  assert.equal(after.request.status, E.SWAP_STATUS.OPEN);
  assert.deepEqual(after, before);
});

test('37: concurrent completions produce exactly one success and one conflict', async () => {
  const scenario = await makeFailureScenario();
  const responses = await Promise.all([
    api(`/swap-requests/${scenario.request._id}/complete`, {
      token: tokenFor(scenario.completer),
      method: 'POST',
    }),
    api(`/swap-requests/${scenario.request._id}/complete`, {
      token: tokenFor(scenario.completer),
      method: 'POST',
    }),
  ]);
  assert.deepEqual(
    responses.map((response) => response.status).sort((a, b) => a - b),
    [200, 409],
  );
});

test('37: concurrent completions of competing requests revoke the losing request', async () => {
  const scenario = await makeFailureScenario({ completerOwnOpenRequest: true });
  const [request, reverseRequest] = scenario.requests;
  const responses = await Promise.all([
    api(`/swap-requests/${request._id}/complete`, { token: tokenFor(scenario.completer), method: 'POST' }),
    api(`/swap-requests/${reverseRequest._id}/complete`, { token: tokenFor(scenario.requester), method: 'POST' }),
  ]);
  assert.deepEqual(responses.map(({ status }) => status).sort(), [200, 409]);
  const requests = await SwapRequest.find({ _id: { $in: [request._id, reverseRequest._id] } }).lean();
  assert.deepEqual(requests.map(({ status }) => status).sort(), [E.SWAP_STATUS.COMPLETED, E.SWAP_STATUS.REVOKED]);
});
