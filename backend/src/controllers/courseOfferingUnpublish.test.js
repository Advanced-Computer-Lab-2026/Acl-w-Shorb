// Req 27 — POST /api/course-offerings/:id/unpublish and POST /api/course-offerings/unpublish.
// TA clarification: only a published group template or a completed student schedule (Ready for
// Student Review / Processed) blocks unpublishing; an editable Advisor draft does not.
// Run from the backend/ folder: node --test src/controllers/courseOfferingUnpublish.test.js
// Fixtures are tracked in swapRequestTestUtils.js and deleted by _id only.
import 'dotenv/config';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

import app from '../app.js';
import * as E from '../constants/index.js';
import { CourseOffering, ScheduleGroup, Section } from '../models/index.js';
import {
  RUN, api, tokenFor, connectDb, disconnectDb, cleanupFixtures,
  startTestServer, stopTestServer,
  makeTerm, makeStudent, makeStaff, makeCourse, makeOffering, makeSection, makeGroup, itemFor, makeSchedule,
  makeSlotChangeRequest,
} from './swapRequestTestUtils.js';

let admin;
let n = 0;

before(async () => {
  await connectDb();
  await startTestServer(app);
  admin = await makeStaff({ name: `Unpublish Admin ${RUN}`, email: `unpub${RUN}@guc.edu.eg`, role: E.ROLES.ADMINISTRATOR });
});

after(async () => {
  await cleanupFixtures();
  await stopTestServer();
  await disconnectDb();
});

/** A far-future (so still open) term; other suites pick random years too, so retry on a taken year. */
async function makeOpenTerm(attempt = 0) {
  const year = 5000 + Math.floor(Math.random() * 4000);
  try {
    return await makeTerm({ academicYear: `${year}/${year + 1}`, season: E.SEASONS.WINTER, isCurrent: false });
  } catch (err) {
    if (err?.code === 11000 && attempt < 5) return makeOpenTerm(attempt + 1);
    throw err;
  }
}

/**
 * A published offering in an open term, used by one schedule per entry of `schedules`
 * (a state, or { state, revision, itemState }).
 */
async function scenario(schedules = [], { published = true } = {}) {
  n += 1;
  const term = await makeOpenTerm();
  const course = await makeCourse(`UNPUB ${Math.floor(Math.random() * 1e7)}${n}`, 20000 + n);
  const offering = await makeOffering(term, course);
  if (published) await CourseOffering.updateOne({ _id: offering._id }, { $set: { status: E.PUBLICATION_STATUS.PUBLISHED } });
  const lecture = await makeSection({
    offering, term, course, day: 'SAT', startMinute: 510, endMinute: 555, room: `UP-${RUN}-${n}`,
  });
  const made = [];
  for (const [i, spec] of schedules.entries()) {
    const { state, revision, itemState } = typeof spec === 'string' ? { state: spec } : spec;
    // eslint-disable-next-line no-await-in-loop
    const student = await makeStudent(21000 + n * 10 + i, { studentType: E.STUDENT_TYPES.ADVISING });
    const item = { ...itemFor(course, offering, { lecture: lecture._id }), ...(itemState ? { state: itemState } : {}) };
    // eslint-disable-next-line no-await-in-loop
    const schedule = await makeSchedule(student, term, { kind: E.SCHEDULE_KINDS.ADVISING, state, items: [item] });
    // eslint-disable-next-line no-await-in-loop
    if (revision) await schedule.constructor.updateOne({ _id: schedule._id }, { $set: { revision } });
    made.push({ student, schedule });
  }
  return { term, course, offering, lecture, schedules: made };
}

const statusOf = async (offering) => (await CourseOffering.findById(offering._id).lean()).status;
const unpublish = (offering, token = tokenFor(admin)) => api(`/course-offerings/${offering._id}/unpublish`, { token, method: 'POST' });

/* ---------------------------- drafts do not block ---------------------------- */

test('an offering used only by Advisor drafts can be unpublished, with a note about the drafts', async () => {
  const { offering } = await scenario([E.SCHEDULE_STATES.DRAFT, E.SCHEDULE_STATES.DRAFT]);
  const res = await unpublish(offering);
  assert.equal(res.status, 200, res.raw);
  assert.match(res.body.message, /back to draft\. 2 Advisor draft schedules still use it/);
  assert.equal(res.body.offering.status, E.PUBLICATION_STATUS.DRAFT);
  assert.equal(await statusOf(offering), E.PUBLICATION_STATUS.DRAFT);
});

test('a reopened schedule (back in draft, revision 2) does not block unpublishing', async () => {
  const { offering } = await scenario([{ state: E.SCHEDULE_STATES.DRAFT, revision: 2 }]);
  const res = await unpublish(offering);
  assert.equal(res.status, 200, res.raw);
  assert.match(res.body.message, /1 Advisor draft schedule still uses it/);
});

test('an unused offering unpublishes with the plain message and no note', async () => {
  const { offering } = await scenario([]);
  const res = await unpublish(offering);
  assert.equal(res.status, 200, res.raw);
  assert.equal(res.body.message, `${offering.courseCode} is unpublished and back to draft`);
});

test('the Advisor draft keeps its item after the offering is unpublished', async () => {
  const { offering, schedules } = await scenario([E.SCHEDULE_STATES.DRAFT]);
  assert.equal((await unpublish(offering)).status, 200);
  const after = await schedules[0].schedule.constructor.findById(schedules[0].schedule._id).lean();
  assert.equal(after.items.length, 1);
  assert.equal(String(after.items[0].offering), String(offering._id));
});

/* ------------------------ completed schedules still block ------------------------ */

for (const state of [E.SCHEDULE_STATES.READY_FOR_REVIEW, E.SCHEDULE_STATES.PROCESSED]) {
  test(`a ${state} student schedule still blocks unpublishing, even next to a draft`, async () => {
    const { offering, schedules } = await scenario([E.SCHEDULE_STATES.DRAFT, state]);
    const res = await unpublish(offering);
    assert.equal(res.status, 409, res.raw);
    assert.match(res.body.message, /used by 1 student schedule \(/);
    assert.ok(res.body.message.includes(schedules[1].student.studentId), 'names the completed schedule');
    assert.ok(!res.body.message.includes(schedules[0].student.studentId), 'does not name the draft');
    assert.equal(await statusOf(offering), E.PUBLICATION_STATUS.PUBLISHED);
  });
}

test('a processed schedule whose item using the offering was revoked does not block', async () => {
  const { offering } = await scenario([{ state: E.SCHEDULE_STATES.PROCESSED, itemState: E.SCHEDULE_ITEM_STATES.REVOKED }]);
  const res = await unpublish(offering);
  assert.equal(res.status, 200, res.raw);
});

test('a published group template blocks unpublishing; a draft template does not', async () => {
  const { term, course, offering, lecture } = await scenario([]);
  const group = await makeGroup(term, 4000 + n);
  const entry = { course: course._id, courseCode: course.code, offering: offering._id, sections: { lecture: lecture._id } };
  await ScheduleGroup.updateOne({ _id: group._id }, { $set: { entries: [entry], status: E.PUBLICATION_STATUS.DRAFT } });
  assert.equal((await unpublish(offering)).status, 200, 'draft template does not block');

  await CourseOffering.updateOne({ _id: offering._id }, { $set: { status: E.PUBLICATION_STATUS.PUBLISHED } });
  await ScheduleGroup.updateOne({ _id: group._id }, { $set: { status: E.PUBLICATION_STATUS.PUBLISHED } });
  const res = await unpublish(offering);
  assert.equal(res.status, 409, res.raw);
  assert.match(res.body.message, /used by 1 schedule template/);
});

test('assigned seats with no completed schedule still block unpublishing', async () => {
  const { offering, lecture } = await scenario([E.SCHEDULE_STATES.DRAFT]);
  await Section.updateOne({ _id: lecture._id }, { $set: { assignedCount: 3 } });
  try {
    const res = await unpublish(offering);
    assert.equal(res.status, 409, res.raw);
    assert.match(res.body.message, /3 student seats are still assigned/);
  } finally {
    // The Section model refuses to delete a slot with seats, so give them back for cleanup.
    await Section.updateOne({ _id: lecture._id }, { $set: { assignedCount: 0 } });
  }
});

test('a pending slot-change request on a completed schedule blocks unpublishing', async () => {
  const { term, course, offering, lecture, schedules } = await scenario([E.SCHEDULE_STATES.READY_FOR_REVIEW]);
  const { student, schedule } = schedules[0];
  await makeSlotChangeRequest({
    term: term._id, schedule: schedule._id, scheduleItem: schedule.items[0]._id, student: student._id,
    studentId: student.studentId, course: course._id, courseCode: course.code,
    componentType: E.COMPONENT_TYPES.LECTURE, currentSection: lecture._id,
  });
  const res = await unpublish(offering);
  assert.equal(res.status, 409, res.raw);
  assert.match(res.body.message, /1 pending slot-change request refers to it/);
});

/* ------------------------------- other guards ------------------------------- */

test('an offering that is not published cannot be unpublished', async () => {
  const { offering } = await scenario([E.SCHEDULE_STATES.DRAFT], { published: false });
  const res = await unpublish(offering);
  assert.equal(res.status, 409, res.raw);
  assert.match(res.body.message, /is not published/);
});

test('only an Administrator can unpublish', async () => {
  const { offering } = await scenario([E.SCHEDULE_STATES.DRAFT]);
  const advisor = await makeStaff({ name: `Unpublish Advisor ${RUN}`, email: `unpubadv${RUN}@guc.edu.eg`, role: E.ROLES.ADVISOR });
  assert.equal((await unpublish(offering, tokenFor(advisor))).status, 403);
  assert.equal((await api(`/course-offerings/${offering._id}/unpublish`, { method: 'POST' })).status, 401);
  assert.equal(await statusOf(offering), E.PUBLICATION_STATUS.PUBLISHED);
});

/* --------------------------------- bulk --------------------------------- */

test('bulk unpublish skips drafts as blockers and reports them per offering', async () => {
  const { term, offering } = await scenario([E.SCHEDULE_STATES.DRAFT]);
  const res = await api('/course-offerings/unpublish', {
    token: tokenFor(admin), method: 'POST', json: { term: term._id, offeringIds: [offering._id] },
  });
  assert.equal(res.status, 200, res.raw);
  assert.equal(res.body.failed.length, 0);
  assert.equal(res.body.unpublished[0].note, '1 Advisor draft schedule still uses it and must replace it before being sent to the student');
  assert.equal(await statusOf(offering), E.PUBLICATION_STATUS.DRAFT);
});

test('bulk unpublish of a whole term: draft-only offering succeeds, processed one fails, unused one has no note', async () => {
  const a = await scenario([E.SCHEDULE_STATES.DRAFT]);
  // Two more offerings in the same term.
  const course2 = await makeCourse(`UNPUB ${Math.floor(Math.random() * 1e7)}9`, 29000 + n);
  const course3 = await makeCourse(`UNPUB ${Math.floor(Math.random() * 1e7)}8`, 28000 + n);
  const blocked = await makeOffering(a.term, course2);
  const unused = await makeOffering(a.term, course3);
  await CourseOffering.updateMany({ _id: { $in: [blocked._id, unused._id] } }, { $set: { status: E.PUBLICATION_STATUS.PUBLISHED } });
  const student = await makeStudent(29900 + n);
  await makeSchedule(student, a.term, { state: E.SCHEDULE_STATES.PROCESSED, items: [itemFor(course2, blocked)] });

  const res = await api('/course-offerings/unpublish', { token: tokenFor(admin), method: 'POST', json: { term: a.term._id } });
  assert.equal(res.status, 200, res.raw);
  assert.match(res.body.message, /^2 offerings unpublished, 1 could not be unpublished$/);
  const byId = Object.fromEntries(res.body.unpublished.map((o) => [String(o._id), o]));
  assert.ok(byId[String(a.offering._id)].note);
  assert.equal(byId[String(unused._id)].note, undefined);
  assert.equal(res.body.failed.length, 1);
  assert.equal(String(res.body.failed[0]._id), String(blocked._id));
  assert.equal(await statusOf(blocked), E.PUBLICATION_STATUS.PUBLISHED);
});
