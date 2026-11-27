// Req 35 — POST /api/swap-requests (submit a whole-schedule swap request).
// Run from the backend/ folder:  node --test src/controllers/swapRequestSubmit.test.js
// Fixtures are created in `before` and deleted (only those) in `after`; collections are never wiped.
// The current term's swapDeadline is moved 48h ahead for the run and restored in `after`.
import 'dotenv/config';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

import app from '../app.js';
import * as E from '../constants/index.js';
import { AcademicTerm, Schedule, ScheduleGroup, SwapRequest } from '../models/index.js';
import {
  api, tokenFor, inHours, connectDb, disconnectDb, cleanupFixtures,
  startTestServer, stopTestServer,
  ensureCurrentTerm, makeGroup, makeStudent, makeSchedule,
} from './swapRequestTestUtils.js';

// Disjoint from the signatures used by the other swap suites.
const SIG = 'SUB 801|SUB 802';
const OTHER_SIG = 'SUB 803|SUB 804';

const fx = {};

async function publish(group, { signature = SIG, tutorials = [1, 2], status = E.PUBLICATION_STATUS.PUBLISHED } = {}) {
  await ScheduleGroup.updateOne(
    { _id: group._id },
    { $set: { status, courseSignature: signature, tutorialNumbers: tutorials } },
  );
}

// Processed standard schedule in `group`, tutorial `tutorial`, registering SIG's courses.
async function processedSchedule(student, group, tutorial = 1, state = E.SCHEDULE_STATES.PROCESSED) {
  const schedule = await makeSchedule(student, fx.T1, { state, standardGroup: group, items: [] });
  await Schedule.updateOne({ _id: schedule._id }, { $set: { courseSignature: SIG, standardTutorial: tutorial } });
  return schedule;
}

const place = (group, tutorialNumber) => ({ groupId: String(group._id), tutorialNumber });
const submit = (student, desiredGroups, extra = {}) => api('/swap-requests', {
  token: tokenFor(student), method: 'POST', json: { desiredGroups, ...extra },
});

before(async () => {
  if (!process.env.MONGO_URI) {
    throw new Error('MONGO_URI is not set — run these tests from the backend/ folder with a backend/.env.');
  }
  if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET is not set (see backend/.env.example).');
  await connectDb();

  fx.T1 = await ensureCurrentTerm();
  fx.originalDeadline = fx.T1.swapDeadline;
  await AcademicTerm.updateOne({ _id: fx.T1._id }, { $set: { swapDeadline: inHours(48) } });
  fx.T1 = await AcademicTerm.findById(fx.T1._id);

  fx.gA = await makeGroup(fx.T1, 201); // submitters live here, tutorial 1
  fx.gB = await makeGroup(fx.T1, 202); // eligible destination
  fx.gDraft = await makeGroup(fx.T1, 203); // not published
  fx.gOther = await makeGroup(fx.T1, 204); // different course set
  await publish(fx.gA, { tutorials: [1, 2, 3] });
  await publish(fx.gB, { tutorials: [1, 2] });
  await publish(fx.gDraft, { status: E.PUBLICATION_STATUS.DRAFT });
  await publish(fx.gOther, { signature: OTHER_SIG });

  fx.s1 = await makeStudent(201); // main submit, duplicate, identity checks
  fx.s2 = await makeStudent(202); // invalid / ineligible bodies (nothing is created)
  fx.s3 = await makeStudent(203); // draft schedule
  fx.s4 = await makeStudent(204, { studentType: E.STUDENT_TYPES.ADVISING });
  fx.s5 = await makeStudent(205); // deadline passed
  fx.s6 = await makeStudent(206); // withdraw then submit again
  fx.s7 = await makeStudent(207); // no schedule at all

  fx.sc1 = await processedSchedule(fx.s1, fx.gA);
  fx.sc2 = await processedSchedule(fx.s2, fx.gA);
  fx.sc3 = await processedSchedule(fx.s3, fx.gA, 1, E.SCHEDULE_STATES.DRAFT);
  fx.sc5 = await processedSchedule(fx.s5, fx.gA);
  fx.sc6 = await processedSchedule(fx.s6, fx.gA);

  await startTestServer(app);
});

after(async () => {
  if (fx.T1) await AcademicTerm.updateOne({ _id: fx.T1._id }, { $set: { swapDeadline: fx.originalDeadline } });
  // API-created requests bypass makeRequest's fixture tracking.
  const requesterIds = [fx.s1, fx.s2, fx.s3, fx.s4, fx.s5, fx.s6, fx.s7]
    .filter(Boolean).map((student) => student._id);
  if (requesterIds.length) await SwapRequest.deleteMany({ requester: { $in: requesterIds } });
  await cleanupFixtures();
  await stopTestServer();
  await disconnectDb();
});

test('35: submit with several desired tutorials -> 201, current group comes from the schedule', async () => {
  const { status, body, raw } = await submit(fx.s1, [place(fx.gB, 1), place(fx.gB, 2), place(fx.gA, 2)], {
    // Clients must not be able to set these: the server fills them in.
    currentGroup: String(fx.gB._id), currentTutorial: 2, term: String(fx.gB._id), courseSignature: 'FAKE',
  });
  assert.equal(status, 201);
  assert.equal(body.status, E.SWAP_STATUS.OPEN);
  assert.equal(body.role, 'submitter');
  assert.equal(body.desiredGroups.length, 3);
  assert.equal(String(body.currentGroup._id), String(fx.gA._id));
  assert.equal(body.currentGroup.tutorialNumber, 1);
  assert.ok(!raw.includes('studentId'), 'a studentId field name leaked');

  const persisted = await SwapRequest.findById(body.requestId);
  assert.equal(String(persisted.requester), String(fx.s1._id));
  assert.equal(String(persisted.term), String(fx.T1._id));
  assert.equal(String(persisted.requesterSchedule), String(fx.sc1._id));
  assert.equal(String(persisted.currentGroup), String(fx.gA._id));
  assert.equal(persisted.currentTutorial, 1);
  assert.equal(persisted.courseSignature, SIG);
  assert.deepEqual(persisted.desiredTutorials, [1, 2, 2]);
  assert.equal(persisted.expiresAt.getTime(), fx.T1.swapDeadline.getTime());
  assert.equal(persisted.requesterStudentId, fx.s1.studentId);
  assert.equal(persisted.history.at(-1).to, E.SWAP_STATUS.OPEN);
});

test('35: a second request can be submitted while the first is open', async () => {
  const { status, body } = await submit(fx.s1, [place(fx.gA, 3)]);
  assert.equal(status, 201);
  assert.equal(body.status, E.SWAP_STATUS.OPEN);
  const open = await SwapRequest.countDocuments({
    requester: fx.s1._id, term: fx.T1._id, status: E.SWAP_STATUS.OPEN,
  });
  assert.equal(open, 2);
});

test('35: an open request blocks a duplicate destination, including requests with multiple tutorials', async () => {
  const duplicate = await submit(fx.s1, [place(fx.gB, 2)]);
  assert.equal(duplicate.status, 409);
  assert.equal(duplicate.body.details.openRequestIds.length, 1);

  const { status, body } = await api('/swaps/swap-destinations', { token: tokenFor(fx.s1) });
  assert.equal(status, 200);
  const destination = body.destinations.find((group) => group._id === String(fx.gB._id) && group.tutorialNumber === 2);
  assert.deepEqual(destination.openRequestIds, duplicate.body.details.openRequestIds);
});

test('35: after withdrawing, the student can submit a new request', async () => {
  const first = await submit(fx.s6, [place(fx.gB, 1)]);
  assert.equal(first.status, 201);
  const withdrawn = await api(`/swap-requests/${first.body.requestId}/withdraw`, {
    token: tokenFor(fx.s6), method: 'PATCH',
  });
  assert.equal(withdrawn.status, 200);
  const again = await submit(fx.s6, [place(fx.gB, 1)]);
  assert.equal(again.status, 201);
  assert.notEqual(String(again.body.requestId), String(first.body.requestId));
  const otherTutorial = await submit(fx.s6, [place(fx.gB, 2)]);
  assert.equal(otherTutorial.status, 201);
});

test('35: duplicate selections are stored once', async () => {
  // s2 never keeps a request: remove it right away so later cases still see "no open request".
  const { status, body } = await submit(fx.s2, [place(fx.gB, 1), place(fx.gB, 1)]);
  assert.equal(status, 201);
  assert.equal(body.desiredGroups.length, 1);
  await SwapRequest.deleteOne({ _id: body.requestId });
});

test('35: own tutorial, other course set, unpublished group and unknown tutorial -> 400', async () => {
  const own = await submit(fx.s2, [place(fx.gA, 1)]);
  assert.equal(own.status, 400);
  assert.match(own.body.message, /not eligible/i);

  const otherSet = await submit(fx.s2, [place(fx.gOther, 1)]);
  assert.equal(otherSet.status, 400);

  const draft = await submit(fx.s2, [place(fx.gDraft, 1)]);
  assert.equal(draft.status, 400);

  const noSuchTutorial = await submit(fx.s2, [place(fx.gB, 9)]);
  assert.equal(noSuchTutorial.status, 400);

  // One bad entry rejects the whole request.
  const mixed = await submit(fx.s2, [place(fx.gB, 1), place(fx.gOther, 1)]);
  assert.equal(mixed.status, 400);

  assert.equal(await SwapRequest.countDocuments({ requester: fx.s2._id }), 0);
});

test('35: empty or malformed selection -> 400', async () => {
  for (const bad of [undefined, null, [], 'x', [{}], [{ groupId: 'nope' }], [{ groupId: String(fx.gB._id), tutorialNumber: 0 }]]) {
    const { status } = await submit(fx.s2, bad);
    assert.equal(status, 400, `expected 400 for ${JSON.stringify(bad)}`);
  }
});

test('35: a schedule that is not processed -> 409', async () => {
  const { status, body } = await submit(fx.s3, [place(fx.gB, 1)]);
  assert.equal(status, 409);
  assert.match(body.message, /processed/i);
});

test('35: a student with no schedule -> 409', async () => {
  const { status } = await submit(fx.s7, [place(fx.gB, 1)]);
  assert.equal(status, 409);
});

test('35: after the swap deadline -> 409', async () => {
  await AcademicTerm.updateOne({ _id: fx.T1._id }, { $set: { swapDeadline: inHours(-1) } });
  try {
    const { status, body } = await submit(fx.s5, [place(fx.gB, 1)]);
    assert.equal(status, 409);
    assert.match(body.message, /deadline/i);
    assert.equal(await SwapRequest.countDocuments({ requester: fx.s5._id }), 0);
  } finally {
    await AcademicTerm.updateOne({ _id: fx.T1._id }, { $set: { swapDeadline: inHours(48) } });
  }
});

test('35: advising students and signed-out users are refused', async () => {
  const advising = await submit(fx.s4, [place(fx.gB, 1)]);
  assert.equal(advising.status, 403);

  const anonymous = await api('/swap-requests', { method: 'POST', json: { desiredGroups: [place(fx.gB, 1)] } });
  assert.equal(anonymous.status, 401);
});
