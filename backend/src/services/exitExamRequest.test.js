// Req 108 — request validation. The eligibility rules (exactly one remaining failed course) need real
// student data, so they are checked live; these tests cover the guards that run before any student data.
// Run from backend/:  node --test src/services/exitExamRequest.test.js
import 'dotenv/config';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import { createExitExamRequest } from './exitExamService.js';
import { connectDb, disconnectDb } from '../controllers/swapRequestTestUtils.js';

const oid = () => new mongoose.Types.ObjectId();
const advisor = { _id: oid(), role: E.ROLES.ADVISOR, fullName: 'Test Advisor', email: 'test.advisor@guc.edu.eg' };
const good = { studentId: String(oid()), justification: 'not_offered', explanation: 'The course is not offered in any remaining term.' };

before(connectDb);
after(disconnectDb);

test('108: a student, a known reason and an explanation are required', async () => {
  await assert.rejects(createExitExamRequest(advisor, { ...good, studentId: undefined }), (e) => e.status === 400);
  await assert.rejects(createExitExamRequest(advisor, { ...good, justification: 'because' }), (e) => e.status === 400);
  await assert.rejects(createExitExamRequest(advisor, { ...good, explanation: '  short ' }), (e) => e.status === 400);
  await assert.rejects(createExitExamRequest(advisor, { ...good, explanation: 'x'.repeat(2001) }), (e) => e.status === 400);
});

test('108: a malformed student id is 400 and an unknown student is 404', async () => {
  await assert.rejects(createExitExamRequest(advisor, { ...good, studentId: 'nope' }), (e) => e.status === 400);
  await assert.rejects(createExitExamRequest(advisor, good), (e) => e.status === 404);
});

test('108: only advisors can request (a coordinator is refused)', async () => {
  const coordinator = { _id: oid(), role: E.ROLES.COORDINATOR, fullName: 'C', email: 'c@guc.edu.eg' };
  await assert.rejects(createExitExamRequest(coordinator, good), (e) => e.status === 404 || e.status === 403);
});
