// HTTP integration test for Coordinator auto-creating standard schedule templates (normal students).
//   AUTO_SCHEDULE_INTEGRATION=1 node --test src/controllers/scheduleGroupAuto.integration.test.js
import 'dotenv/config';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import mongoose from 'mongoose';
import connectDB from '../config/db.js';
import app from '../app.js';
import {
  AcademicTerm, Course, CourseOffering, ScheduleGroup, Section, Staff,
} from '../models/index.js';
import { setAuthCookie } from '../utils/tokens.js';

const DAY = 24 * 60 * 60 * 1000;

test('Coordinator auto-create templates: preview missing groups, clash-free lecture pick, batch create & skip duplicates', {
  skip: process.env.AUTO_SCHEDULE_INTEGRATION !== '1',
  timeout: 120000,
}, async (t) => {
  await connectDB();
  if (!mongoose.connection.name.startsWith('usms_')) {
    throw new Error('Run this test only against your own usms_* database');
  }

  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const api = async (user, path, method = 'POST', body) => {
    let cookie;
    setAuthCookie({ cookie: (name, value) => { cookie = `${name}=${value}`; } }, user);
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/schedule-groups${path}`, {
      method,
      headers: { cookie, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: response.status, body: await response.json() };
  };

  const tag = randomBytes(3).toString('hex');
  const number = parseInt(tag, 16);
  const created = { users: [], courses: [], offerings: [], term: null };

  t.after(async () => {
    await ScheduleGroup.collection.deleteMany({ term: created.term });
    await Section.collection.deleteMany({ offering: { $in: created.offerings } });
    await CourseOffering.collection.deleteMany({ _id: { $in: created.offerings } });
    await Course.collection.deleteMany({ _id: { $in: created.courses } });
    await Staff.collection.deleteMany({ _id: { $in: created.users } });
    if (created.term) await AcademicTerm.collection.deleteOne({ _id: created.term });
    await mongoose.disconnect();
  });

  const year = 2200 + (number % 600);
  const { insertedId: termId } = await AcademicTerm.collection.insertOne({
    academicYear: `${year}/${year + 1}`,
    season: 'winter',
    name: `AutoTpl test ${tag}`,
    isCurrent: false,
    timezone: 'Africa/Cairo',
    termStart: new Date(Date.now() - DAY),
    termEnd: new Date(Date.now() + 60 * DAY),
    teachingStart: new Date(Date.now() - DAY),
    teachingEnd: new Date(Date.now() + 50 * DAY),
    advisingDeadline: new Date(Date.now() + 7 * DAY),
    swapDeadline: new Date(Date.now() + 7 * DAY),
  });
  created.term = termId;

  const coordinator = await Staff.create({
    fullName: `Coord ${tag}`, email: `tpl.coord.${tag}@guc.edu.eg`, role: 'coordinator', passwordHash: 'test',
  });
  const advisor = await Staff.create({
    fullName: `Adv ${tag}`, email: `tpl.adv.${tag}@guc.edu.eg`, role: 'advisor', passwordHash: 'test', advising: { isMember: true },
  });
  created.users.push(coordinator._id, advisor._id);

  // Use DMET semester 10 (rarely occupied in catalogue) so catalogueGaps stays empty or predictable.
  const codeBase = 100 + (number % 800);
  const makeCourse = async (n) => {
    const course = await Course.create({
      code: `ZTPL ${n}`, name: `Tpl ${tag} ${n}`, creditHours: 4,
      contactHours: { lecture: 2, tutorial: 2, lab: 0 }, courseType: 'core',
      offeringSeasons: ['winter'], placements: [{ major: 'DMET', semester: 10 }],
    });
    const offering = await CourseOffering.create({
      course: course._id, courseCode: course.code, term: termId, status: 'published',
      eligibleGroups: [{ major: 'DMET', semester: 10 }],
    });
    created.courses.push(course._id);
    created.offerings.push(offering._id);
    return { course, offering };
  };
  const slot = (c, type, groupNumber, studyGroup, day, start) => Section.create({
    offering: c.offering._id, term: termId, course: c.course._id, type, groupNumber,
    major: 'DMET', semester: 10, studyGroup, capacity: 30,
    meetings: [{ day, startMinute: start, endMinute: start + 90, room: `R${groupNumber}` }],
  });

  const c1 = await makeCourse(codeBase);
  const c2 = await makeCourse(codeBase + 1);

  // Study Group 1: c1 has 2 lectures; L1 clashes with c2 Tut 2 (SUN 495), L2 (MON 495) is clash-free!
  await slot(c1, 'lecture', 1, 1, 'SUN', 495);
  const c1L2 = await slot(c1, 'lecture', 2, 1, 'MON', 495);
  await slot(c2, 'lecture', 1, 1, 'MON', 600);
  await slot(c1, 'tutorial', 1, 1, 'TUE', 495);
  await slot(c2, 'tutorial', 1, 1, 'TUE', 600);
  await slot(c1, 'tutorial', 2, 1, 'WED', 495);
  await slot(c2, 'tutorial', 2, 1, 'SUN', 495);

  // 1. Advisor gets 403 (Coordinator-only).
  assert.equal((await api(advisor, '/auto-create/preview', 'POST', { term: String(termId) })).status, 403);

  // 2. Batch preview discovers DMET 10 Group 1 and auto-picks clash-free c1L2!
  const preview = await api(coordinator, '/auto-create/preview', 'POST', {
    term: String(termId), major: 'DMET', semester: 10,
  });
  assert.equal(preview.status, 200, JSON.stringify(preview.body));
  assert.equal(preview.body.groups.length, 1);
  const g1 = preview.body.groups[0];
  assert.equal(g1.groupNumber, 1);
  assert.equal(g1.lectures[String(c1.course._id)], String(c1L2._id));
  assert.notEqual(g1.status, 'blocked');

  // 3. Apply creates the template as a draft (and is editable afterwards).
  const apply = await api(coordinator, '/auto-create/apply', 'POST', {
    term: String(termId),
    autoPublish: false,
    groups: [{ major: g1.major, semester: g1.semester, groupNumber: g1.groupNumber, lectures: g1.lectures }],
  });
  assert.equal(apply.status, 201, JSON.stringify(apply.body));
  assert.equal(apply.body.created.length, 1);
  assert.equal(apply.body.created[0].status, 'draft');

  // 4. Re-applying the same group skips it cleanly without crashing.
  const second = await api(coordinator, '/auto-create/apply', 'POST', {
    term: String(termId),
    groups: [{ major: g1.major, semester: g1.semester, groupNumber: g1.groupNumber }],
  });
  assert.equal(second.status, 200);
  assert.equal(second.body.created.length, 0);
  assert.equal(second.body.skipped.length, 1);
});
