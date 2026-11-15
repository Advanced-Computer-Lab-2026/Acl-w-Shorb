// Req 115 — an advising student sees their own exit-exam requests, statuses and the Coordinator's response.
// Run from backend/:  node --test src/services/exitExamMine.test.js
// Only the students and requests created here are deleted in `after`.
import 'dotenv/config';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import { ExitExamRequest } from '../models/index.js';
import { listMyExitExamRequests } from './exitExamService.js';
import {
  connectDb, disconnectDb, cleanupFixtures, makeStudent,
} from '../controllers/swapRequestTestUtils.js';

const oid = () => new mongoose.Types.ObjectId();
const ids = [];
let mine;
let someoneElse;
let normal;

// A request for `student`, made by an advisor whose e-mail must never reach the student.
const request = async (student, over = {}) => {
  const r = await ExitExamRequest.create({
    student: student._id,
    studentSnapshot: { user: student._id, fullName: student.fullName, email: student.email, role: E.ROLES.STUDENT },
    course: oid(),
    courseCode: 'TEST 115',
    justification: E.EXIT_EXAM_JUSTIFICATIONS.NOT_OFFERED,
    explanation: 'Req 115 test request.',
    requestedBy: { user: oid(), fullName: 'Dr. Mona Hassan', email: 'mona.hassan@guc.edu.eg', role: E.ROLES.ADVISOR },
    ...over,
  });
  ids.push(r._id);
  return r;
};

before(async () => {
  await connectDb();
  mine = await makeStudent(1151, { studentType: E.STUDENT_TYPES.ADVISING });
  someoneElse = await makeStudent(1152, { studentType: E.STUDENT_TYPES.ADVISING });
  normal = await makeStudent(1153);
});
after(async () => {
  await ExitExamRequest.deleteMany({ _id: { $in: ids } });
  await cleanupFixtures();
  await disconnectDb();
});

test('115: a pending request shows its status and no response yet', async () => {
  await request(mine);
  const [r] = await listMyExitExamRequests(mine);
  assert.equal(r.courseCode, 'TEST 115');
  assert.equal(r.status, E.DECISION_STATUS.PENDING);
  assert.equal(r.response, null);
  assert.equal(r.requestedBy, 'Dr. Mona Hassan');
});

test('115: a decided request shows the Coordinator response note', async () => {
  const done = await request(mine, {
    courseCode: 'TEST 116',
    decision: {
      status: E.DECISION_STATUS.REJECTED, note: 'Place it in the next Winter term.', decidedAt: new Date(),
      decidedBy: { user: oid(), fullName: 'Dr. Coordinator', email: 'c@guc.edu.eg', role: E.ROLES.COORDINATOR },
    },
  });
  const list = await listMyExitExamRequests(mine);
  const r = list.find((x) => String(x.id) === String(done._id));
  assert.equal(r.status, E.DECISION_STATUS.REJECTED);
  assert.equal(r.response.note, 'Place it in the next Winter term.');
  assert.equal(r.response.decidedBy, 'Dr. Coordinator');
});

test("115: I never see another student's requests, and no e-mail addresses are exposed", async () => {
  const theirs = await request(someoneElse, { courseCode: 'TEST 117' });
  const list = await listMyExitExamRequests(mine);
  assert.equal(list.some((x) => String(x.id) === String(theirs._id)), false);
  assert.equal(JSON.stringify(list).includes('@guc.edu.eg'), false);
});

test('115: a normal student is refused', async () => {
  await assert.rejects(listMyExitExamRequests(normal), (e) => e.status === 403);
});

test('115: an advising student with no requests gets an empty list', async () => {
  const none = await makeStudent(1154, { studentType: E.STUDENT_TYPES.ADVISING });
  assert.deepEqual(await listMyExitExamRequests(none), []);
});
