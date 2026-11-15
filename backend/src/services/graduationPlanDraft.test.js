// Req 106 — a draft is visible only to the advisor who created it.
// Run from backend/:  node --test src/services/graduationPlanDraft.test.js
// Only the plans created here are deleted in `after`.
import 'dotenv/config';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import { GraduationPlan } from '../models/index.js';
import { getMyGraduationPlan, listMyGraduationPlans } from './graduationPlanService.js';
import { connectDb, disconnectDb } from '../controllers/swapRequestTestUtils.js';

const oid = () => new mongoose.Types.ObjectId();
const advisor = { _id: oid(), role: E.ROLES.ADVISOR, fullName: 'Test Advisor', email: 'test.advisor@guc.edu.eg' };
const other = { _id: oid(), role: E.ROLES.ADVISOR, fullName: 'Other Advisor', email: 'other.advisor@guc.edu.eg' };
const ids = [];

const plan = async (createdBy, status) => {
  const p = await GraduationPlan.create({
    student: oid(), createdBy: { user: createdBy._id, role: E.ROLES.ADVISOR }, status,
  });
  ids.push(p._id);
  return p;
};
const has = (list, p) => list.some((x) => String(x._id) === String(p._id));

before(connectDb);
after(async () => {
  await GraduationPlan.deleteMany({ _id: { $in: ids } });
  await disconnectDb();
});

test('106: I see my own draft in my list and can open it', async () => {
  const p = await plan(advisor, E.GRADUATION_PLAN_STATUS.DRAFT);
  assert.ok(has(await listMyGraduationPlans(advisor), p));
  assert.equal(String((await getMyGraduationPlan(advisor, String(p._id)))._id), String(p._id));
});

test('106: another advisor never sees my draft: not in the list, 404 when opened', async () => {
  const p = await plan(advisor, E.GRADUATION_PLAN_STATUS.DRAFT);
  assert.equal(has(await listMyGraduationPlans(other), p), false);
  await assert.rejects(getMyGraduationPlan(other, String(p._id)), (e) => e.status === 404);
});

test('106: the status filter separates drafts from submitted plans', async () => {
  const d = await plan(advisor, E.GRADUATION_PLAN_STATUS.DRAFT);
  const s = await plan(advisor, E.GRADUATION_PLAN_STATUS.SUBMITTED);
  const drafts = await listMyGraduationPlans(advisor, { status: 'draft' });
  assert.ok(has(drafts, d));
  assert.equal(has(drafts, s), false);
  await assert.rejects(listMyGraduationPlans(advisor, { status: 'nope' }), (e) => e.status === 400);
});

test('106: a missing plan is 404 and a malformed id is 400', async () => {
  await assert.rejects(getMyGraduationPlan(advisor, String(oid())), (e) => e.status === 404);
  await assert.rejects(getMyGraduationPlan(advisor, 'nope'), (e) => e.status === 400);
});
