// Req 104 — only my own draft plans can be updated.
// Run from backend/:  node --test src/services/graduationPlanUpdate.test.js
// The guards run before any student data is loaded, so hand-made plan documents are enough.
// Only the plans created here are deleted in `after`.
import 'dotenv/config';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import { GraduationPlan } from '../models/index.js';
import { updateGraduationPlan } from './graduationPlanService.js';
import { connectDb, disconnectDb } from '../controllers/swapRequestTestUtils.js';

const oid = () => new mongoose.Types.ObjectId();
const advisor = { _id: oid(), role: E.ROLES.ADVISOR, fullName: 'Test Advisor', email: 'test.advisor@guc.edu.eg' };
const other = { _id: oid(), role: E.ROLES.ADVISOR, fullName: 'Other Advisor', email: 'other.advisor@guc.edu.eg' };
const body = { terms: [{ academicYear: '2027/2028', season: 'spring', courseIds: [] }] };
const ids = [];

const plan = async (createdBy, status) => {
  const p = await GraduationPlan.create({
    student: oid(), createdBy: { user: createdBy._id, role: E.ROLES.ADVISOR }, status,
  });
  ids.push(p._id);
  return p;
};

before(connectDb);
after(async () => {
  await GraduationPlan.deleteMany({ _id: { $in: ids } });
  await disconnectDb();
});

test('104: a submitted plan cannot be updated', async () => {
  const p = await plan(advisor, E.GRADUATION_PLAN_STATUS.SUBMITTED);
  await assert.rejects(updateGraduationPlan(advisor, String(p._id), body), (e) => e.status === 409 && /submitted/.test(e.message));
});

test('104: an accepted plan cannot be updated either', async () => {
  const p = await plan(advisor, E.GRADUATION_PLAN_STATUS.ACCEPTED);
  await assert.rejects(updateGraduationPlan(advisor, String(p._id), body), (e) => e.status === 409);
});

test('104: another advisor cannot see or update my plan (404)', async () => {
  const p = await plan(advisor, E.GRADUATION_PLAN_STATUS.DRAFT);
  await assert.rejects(updateGraduationPlan(other, String(p._id), body), (e) => e.status === 404);
});

test('104: a missing plan and a malformed id or body are rejected', async () => {
  await assert.rejects(updateGraduationPlan(advisor, String(oid()), body), (e) => e.status === 404);
  await assert.rejects(updateGraduationPlan(advisor, 'nope', body), (e) => e.status === 400);
  await assert.rejects(updateGraduationPlan(advisor, String(oid()), { terms: [] }), (e) => e.status === 400);
});

test('104: the plan is left unchanged when the update is refused', async () => {
  const p = await plan(advisor, E.GRADUATION_PLAN_STATUS.SUBMITTED);
  await assert.rejects(updateGraduationPlan(advisor, String(p._id), body));
  const stored = await GraduationPlan.findById(p._id);
  assert.equal(stored.terms.length, 0);
  assert.equal(stored.status, E.GRADUATION_PLAN_STATUS.SUBMITTED);
});
