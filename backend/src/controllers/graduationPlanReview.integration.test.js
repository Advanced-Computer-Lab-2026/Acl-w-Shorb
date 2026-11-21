// Req 110-114 over HTTP: Coordinator list / filter / search / decision of graduation plans, and the student's accepted plan.
// Runs against the developer's own usms_* database (MONGO_URI) and removes everything it creates. Plans are inserted
// directly in each status (submitted, draft, accepted): building a valid plan needs a near-graduation transcript.
//   GRADUATION_REVIEW_INTEGRATION=1 node --test src/controllers/graduationPlanReview.integration.test.js
import 'dotenv/config';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import mongoose from 'mongoose';
import app from '../app.js';
import { Course, GraduationPlan, Notification, Staff, Student } from '../models/index.js';
import { setAuthCookie } from '../utils/tokens.js';

const DAY = 24 * 60 * 60 * 1000;
const ymd = (date) => new Date(date.getTime() + 2 * 60 * 60 * 1000).toISOString().slice(0, 10); // Cairo calendar day

test('R110–114 Coordinator review of graduation plans and the student view', {
  skip: process.env.GRADUATION_REVIEW_INTEGRATION !== '1', timeout: 120000,
}, async (t) => {
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 15000 });
  if (!mongoose.connection.name.startsWith('usms_')) throw new Error('Run this test only against your own usms_* database');

  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const api = async (user, path, method = 'GET', body) => {
    let cookie;
    setAuthCookie({ cookie: (name, value) => { cookie = `${name}=${value}`; } }, user);
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/graduation-plans${path}`, {
      method, headers: { cookie, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined,
    });
    return { status: response.status, body: await response.json() };
  };

  // ---- fixtures (unique names, all removed in t.after) ----
  const tag = randomBytes(3).toString('hex');
  const number = parseInt(tag, 16);
  const created = { users: [], courses: [] };
  t.after(async () => {
    await GraduationPlan.collection.deleteMany({ student: { $in: created.users } });
    await Notification.collection.deleteMany({ recipient: { $in: created.users } });
    await Course.collection.deleteMany({ _id: { $in: created.courses } });
    await Student.collection.deleteMany({ _id: { $in: created.users } });
    await mongoose.disconnect(); // last: hooks run in the order they were added
  });
  const staff = async (name, fullName, role) => {
    const user = await Staff.create({ fullName: `${fullName} ${tag}`, email: `${name}.${tag}@guc.edu.eg`, role, passwordHash: 'test', advising: { isMember: true } });
    created.users.push(user._id);
    return user;
  };
  const advisorA = await staff('plan.advisor.a', 'Amira Plans', 'advisor');
  const advisorB = await staff('plan.advisor.b', 'Bassem Plans', 'advisor');
  const coordinator = await staff('plan.coordinator', 'Coordinator One', 'coordinator');
  const coordinator2 = await staff('plan.coordinator.two', 'Coordinator Two', 'coordinator');
  const student = async (n, studentType = 'advising') => {
    const s = await Student.create({
      fullName: `Plan Student ${tag} ${n}`, email: `plan.${tag}.${n}@student.guc.edu.eg`,
      studentId: `96-${String(number % 10000).padStart(4, '0')}${n}`, passwordHash: 'test', studentType, major: 'CS', currentSemester: 8,
      ...(studentType === 'advising' ? { assignedAdvisor: advisorA._id } : {}),
    });
    created.users.push(s._id);
    return s;
  };
  const s1 = await student(1);
  const s2 = await student(2);
  const s3 = await student(3);
  const normal = await student(4, 'normal');
  const course = await Course.create({ code: `ZGRD ${100 + (number % 800)}`, name: `Graduation test ${tag}`, creditHours: 4, courseType: 'core', offeringSeasons: ['spring'] });
  created.courses.push(course._id);

  const snap = (u) => ({ user: u._id, fullName: u.fullName, email: u.email, role: u.role, ...(u.studentId ? { studentId: u.studentId } : {}) });
  const plan = (s, advisor, status, submittedDaysAgo, extra = {}) => GraduationPlan.create({
    student: s._id, studentSnapshot: snap(s), createdBy: snap(advisor), status,
    submittedAt: submittedDaysAgo == null ? undefined : new Date(Date.now() - submittedDaysAgo * DAY),
    terms: [{ academicYear: '2026/2027', season: 'spring', creditHourLimit: 24, courses: [{ course: course._id, courseCode: course.code, creditHours: 4 }] }],
    history: submittedDaysAgo == null ? [] : [{ from: 'draft', to: 'submitted', by: snap(advisor), at: new Date(), note: 'Plan submitted' }],
    ...extra,
  });
  const p1 = await plan(s1, advisorA, 'submitted', 0);     // A, today
  const p2 = await plan(s2, advisorB, 'submitted', 10);    // B, 10 days ago
  const p3 = await plan(s3, advisorA, 'draft', null);      // private draft
  const p4 = await plan(s3, advisorB, 'accepted', 20, {     // B, accepted earlier
    decision: { status: 'approved', decidedBy: snap(coordinator), decidedAt: new Date(Date.now() - 15 * DAY), note: 'Earlier acceptance' },
  });
  const ids = (res) => res.body.plans.map((p) => String(p.id)).sort();
  const mine = [p1, p2, p4].map((p) => String(p._id)).sort();
  const scope = (q) => `?advisor=${advisorA._id}${q}`; // keeps assertions to this test's data

  // ---- Req 110: who sees what ----
  const all = await api(coordinator, '?pageSize=100');
  assert.equal(all.status, 200, JSON.stringify(all.body));
  const listed = all.body.plans.map((p) => String(p.id));
  assert.ok(mine.every((id) => listed.includes(id)), 'Coordinator sees submitted and accepted plans');
  assert.ok(!listed.includes(String(p3._id)), 'private drafts are never listed');
  const advisorList = await api(advisorA, '');
  assert.equal(advisorList.status, 200);
  assert.deepEqual(advisorList.body.map((p) => String(p._id)).sort(), [p1, p3].map((p) => String(p._id)).sort(), 'Advisor sees only the plans they created');
  assert.equal((await api(s1, '')).status, 403, 'students cannot list plans');
  const detail = await api(coordinator, `/${p1._id}`);
  assert.equal(detail.status, 200);
  assert.equal(detail.body.plan.terms[0].courses[0].name, course.name, 'course names are shown');
  assert.equal(detail.body.plan.history.length, 1);
  assert.equal((await api(coordinator, `/${p3._id}`)).status, 404, 'a draft cannot be opened by the Coordinator');
  assert.equal((await api(advisorB, `/${p1._id}`)).status, 404, "an Advisor cannot open another Advisor's plan");

  // ---- Req 111: filters ----
  const byAdvisorB = await api(coordinator, `?advisor=${advisorB._id}`);
  assert.deepEqual(ids(byAdvisorB), [p2, p4].map((p) => String(p._id)).sort());
  const submittedB = await api(coordinator, `?advisor=${advisorB._id}&status=submitted`);
  assert.deepEqual(ids(submittedB), [String(p2._id)]);
  assert.equal((await api(coordinator, '?status=draft')).status, 400, 'drafts cannot be asked for');
  const today = ymd(new Date());
  assert.deepEqual(ids(await api(coordinator, scope(`&from=${today}`))), [String(p1._id)], 'submitted from today');
  const range = await api(coordinator, `?advisor=${advisorB._id}&from=${ymd(new Date(Date.now() - 12 * DAY))}&to=${ymd(new Date(Date.now() - 8 * DAY))}`);
  assert.deepEqual(ids(range), [String(p2._id)], 'submission date range');
  assert.equal((await api(coordinator, '?from=2026-13-01')).status, 400);
  const options = await api(coordinator, '/advisor-options');
  assert.equal(options.status, 200);
  assert.equal(options.body.advisors.find((a) => String(a.id) === String(advisorB._id))?.planCount, 2);

  // ---- Req 112: search ----
  assert.deepEqual(ids(await api(coordinator, `?search=${s1.studentId}`)), [String(p1._id)], 'student ID');
  assert.deepEqual(ids(await api(coordinator, `?search=bassem plans ${tag}`)), [p2, p4].map((p) => String(p._id)).sort(), 'Advisor name, any case');
  assert.deepEqual(ids(await api(coordinator, `?search=${encodeURIComponent(advisorA.email)}`)), [String(p1._id)], 'Advisor GUC email');
  assert.equal((await api(coordinator, '?search=%28%5B')).status, 200, 'regex characters are safe');

  // ---- Req 113: decisions ----
  const decide = (user, p, body) => api(user, `/${p._id}/decision`, 'PATCH', body);
  assert.equal((await decide(advisorA, p1, { decision: 'approved', note: 'x' })).status, 403);
  assert.equal((await decide(coordinator, p1, { decision: 'approved' })).status, 400, 'a response note is required');
  assert.equal((await decide(coordinator, p1, { decision: 'maybe', note: 'x' })).status, 400);
  assert.equal((await decide(coordinator, p3, { decision: 'approved', note: 'x' })).status, 404, 'a draft cannot be decided');
  assert.equal((await decide(coordinator, p4, { decision: 'rejected', note: 'x' })).status, 409, 'already accepted');

  // Reject: back to its Advisor as a private draft, decision kept.
  const rejected = await decide(coordinator, p2, { decision: 'rejected', note: 'CSEN 1001 is not offered in Spring 2027.' });
  assert.equal(rejected.status, 200, JSON.stringify(rejected.body));
  const p2Now = await GraduationPlan.findById(p2._id);
  assert.equal(p2Now.status, 'draft');
  assert.equal(p2Now.decision.status, 'rejected');
  assert.equal(p2Now.history.at(-1).to, 'rejected');
  assert.equal((await api(coordinator, `/${p2._id}`)).status, 404, 'a rejected plan leaves the Coordinator list');
  assert.equal((await api(advisorB, `/${p2._id}`)).body.decision.note, 'CSEN 1001 is not offered in Spring 2027.', 'the Advisor sees why');
  assert.equal(await Notification.countDocuments({ recipient: advisorB._id, type: 'graduation_plan_decided' }), 1);
  const rejectionNotice = await Notification.findOne({ recipient: s2._id, type: 'graduation_plan_decided', 'entity.id': p2._id }).lean();
  assert.ok(rejectionNotice?.dedupeKey, 'rejection notifies the owning student with duplicate protection');
  assert.match(rejectionNotice.message, /CSEN 1001 is not offered/);
  assert.equal(rejectionNotice.link, null, 'a rejected draft stays private');

  // Accept: two Coordinators at once, exactly one wins.
  const race = await Promise.all([
    decide(coordinator, p1, { decision: 'approved', note: 'Can graduate by Spring 2027.' }),
    decide(coordinator2, p1, { decision: 'rejected', note: 'Too late.' }),
  ]);
  assert.deepEqual(race.map((r) => r.status).sort(), [200, 409], JSON.stringify(race.map((r) => r.body)));
  const p1Now = await GraduationPlan.findById(p1._id);
  assert.ok(['accepted', 'draft'].includes(p1Now.status));
  const acceptedWon = p1Now.status === 'accepted';
  assert.equal((await Student.findById(s1._id)).graduatingWithinOneYear, acceptedWon, 'flag set only on acceptance');

  // ---- Req 114: the student's accepted plan ----
  const s1View = await api(s1, '/accepted');
  assert.equal(s1View.status, 200);
  assert.equal(s1View.body.plan ? String(s1View.body.plan.id) : null, acceptedWon ? String(p1._id) : null);
  assert.equal((await api(s2, '/accepted')).body.plan, null, 'a rejected plan is not shown to the student');
  const s3View = await api(s3, '/accepted');
  assert.equal(String(s3View.body.plan.id), String(p4._id), 'the accepted plan, not the open draft');
  assert.equal(s3View.body.plan.decision.note, 'Earlier acceptance');
  assert.equal(s3View.body.plan.history, undefined, 'students do not get the review history');
  assert.equal((await api(normal, '/accepted')).status, 403, 'normal students have no graduation plan');
  assert.equal((await api(coordinator, '/accepted')).status, 403);
  if (acceptedWon) assert.equal(await Notification.countDocuments({ recipient: s1._id, type: 'graduation_plan_decided' }), 1);
});
