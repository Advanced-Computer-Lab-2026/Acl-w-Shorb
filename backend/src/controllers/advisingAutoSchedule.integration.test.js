// HTTP + MongoDB transaction integration tests for automatic advising timetable creation.
// Runs against the developer's usms_* database (MONGO_URI) in a throwaway term and cleans up everything it creates.
//   AUTO_SCHEDULE_INTEGRATION=1 node --test src/controllers/advisingAutoSchedule.integration.test.js
import 'dotenv/config';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import mongoose from 'mongoose';
import app from '../app.js';
import {
  AcademicTerm,
  Course,
  CourseAttempt,
  CourseOffering,
  Schedule,
  ScheduleActivity,
  SchedulingPreference,
  Section,
  Staff,
  Student,
} from '../models/index.js';
import { setAuthCookie } from '../utils/tokens.js';

const DAY = 24 * 60 * 60 * 1000;

test('Auto-schedule preview & transactional apply: preferences, locks, auto-fill, partial fill, seat contention & manual editability', {
  skip: process.env.AUTO_SCHEDULE_INTEGRATION !== '1',
  timeout: 120000,
}, async (t) => {
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 15000 });
  if (!mongoose.connection.name.startsWith('usms_')) {
    throw new Error('Run this test only against your own usms_* database');
  }

  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const api = async (user, path, method = 'POST', body) => {
    let cookie;
    setAuthCookie({ cookie: (name, value) => { cookie = `${name}=${value}`; } }, user);
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/schedule${path}`, {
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
    const users = created.users;
    await ScheduleActivity.collection.deleteMany({ student: { $in: users } });
    await SchedulingPreference.collection.deleteMany({ student: { $in: users } });
    await CourseAttempt.collection.deleteMany({ student: { $in: users } });
    await Schedule.collection.deleteMany({ student: { $in: users } });
    await Section.collection.deleteMany({ offering: { $in: created.offerings } });
    await CourseOffering.collection.deleteMany({ _id: { $in: created.offerings } });
    await Course.collection.deleteMany({ _id: { $in: created.courses } });
    await Student.collection.deleteMany({ _id: { $in: users } });
    await Staff.collection.deleteMany({ _id: { $in: users } });
    if (created.term) await AcademicTerm.collection.deleteOne({ _id: created.term });
    await mongoose.disconnect();
  });

  const year = 2150 + (number % 700);
  const { insertedId: termId } = await AcademicTerm.collection.insertOne({
    academicYear: `${year}/${year + 1}`,
    season: 'winter',
    name: `AutoSched test ${tag}`,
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

  const makeStaff = async (name, role, isMember = true) => {
    const user = await Staff.create({
      fullName: `${name} ${tag}`,
      email: `${name}.${tag}@guc.edu.eg`,
      role,
      passwordHash: 'test',
      advising: { isMember },
    });
    created.users.push(user._id);
    return user;
  };
  const advisor = await makeStaff('auto.advisor', 'advisor', true);
  const advisorOut = await makeStaff('auto.advisor.out', 'advisor', false);

  const codeBase = 100 + (number % 800);
  const makeCourse = async (codeNum, contactHours, extra = {}) => {
    const course = await Course.create({
      code: `ZAUT ${codeNum}`,
      name: `AutoSched ${tag} ${codeNum}`,
      creditHours: 4,
      contactHours,
      courseType: 'core',
      offeringSeasons: ['winter'],
      placements: [{ major: 'CS', semester: 5 }],
      ...extra,
    });
    const offering = await CourseOffering.create({
      course: course._id,
      courseCode: course.code,
      term: termId,
      status: 'published',
      eligibleGroups: [{ major: 'CS', semester: 5 }],
    });
    created.courses.push(course._id);
    created.offerings.push(offering._id);
    return { course, offering };
  };
  const makeSlot = (c, type, groupNumber, day, startMinute, capacity = 20, assignedCount = 0) => Section.create({
    offering: c.offering._id,
    term: termId,
    course: c.course._id,
    type,
    groupNumber,
    capacity,
    assignedCount,
    meetings: [{ day, startMinute, endMinute: startMinute + 90, room: `A${groupNumber}` }],
  });

  const c1 = await makeCourse(codeBase, { lecture: 2, tutorial: 2, lab: 2 });
  const c2 = await makeCourse(codeBase + 1, { lecture: 2, tutorial: 2, lab: 0 });

  const c1Lec = await makeSlot(c1, 'lecture', 1, 'SAT', 510, 50, 5);
  const c1TutThu = await makeSlot(c1, 'tutorial', 1, 'THU', 510, 20, 0);
  const c1TutSun = await makeSlot(c1, 'tutorial', 2, 'SUN', 510, 20, 0);
  const c1TutMon = await makeSlot(c1, 'tutorial', 3, 'MON', 600, 20, 0);
  const c1LabLast = await makeSlot(c1, 'lab', 1, 'SAT', 600, 1, 0); // exactly 1 seat left!
  const c2Lec = await makeSlot(c2, 'lecture', 1, 'SUN', 600, 50, 2);
  const c2TutWed = await makeSlot(c2, 'tutorial', 1, 'WED', 510, 20, 0);

  const makeStudent = async (n, studentType = 'advising') => {
    const student = await Student.create({
      fullName: `Auto Student ${tag} ${n}`,
      email: `auto.student.${tag}.${n}@student.guc.edu.eg`,
      studentId: `96-${String(number % 10000).padStart(4, '0')}${n}`,
      passwordHash: 'test',
      studentType,
      major: 'CS',
      currentSemester: 5,
      assignedAdvisor: advisor._id,
      workflow: { term: termId },
    });
    created.users.push(student._id);
    return student;
  };

  const s1 = await makeStudent(1);
  const normalStudent = await makeStudent(2, 'normal');

  // Record c1 as failed (mandatory) for s1, and a day_off THU preference.
  await CourseAttempt.create({
    student: s1._id,
    course: c1.course._id,
    courseCode: c1.course.code,
    courseName: c1.course.name,
    creditHours: 4,
    academicYear: `${year - 1}/${year}`,
    season: 'spring',
    semesterNumber: 4,
    attemptType: 'regular',
    result: 'failed',
  });
  await SchedulingPreference.create({
    student: s1._id,
    term: termId,
    items: [{ kind: 'day_off', priority: 1, day: 'THU' }],
  });

  // 1. Access control checks.
  assert.equal((await api(s1, `/${s1._id}/auto-schedule/preview`, 'POST', { termId: String(termId) })).status, 403);
  assert.equal((await api(advisorOut, `/${s1._id}/auto-schedule/preview`, 'POST', { termId: String(termId) })).status, 403);
  assert.equal((await api(advisor, `/${normalStudent._id}/auto-schedule/preview`, 'POST', { termId: String(termId) })).status, 403);

  // 2. Auto-fill preview from scratch (no draft yet) respects day_off THU and proposes c1 (mandatory) + c2 (eligible).
  const preview = await api(advisor, `/${s1._id}/auto-schedule/preview`, 'POST', {
    termId: String(termId),
    courseMode: 'auto_fill',
  });
  assert.equal(preview.status, 200, JSON.stringify(preview.body));
  assert.equal(preview.body.completeFound, true);
  assert.equal(preview.body.coursesToAdd.length, 2);
  assert.equal(preview.body.coursesToAdd[0].courseCode, c1.course.code);
  assert.equal(preview.body.coursesToAdd[0].source, 'mandatory');
  const topOption = preview.body.alternatives[0];
  assert.equal(topOption.isPartial, false);
  assert.equal(topOption.metrics.satisfiedCount, 1); // THU day off satisfied
  assert.ok(!topOption.metrics.activeDays.includes('THU'));

  // 3. Concurrency check: take the last seat of c1LabLast BEFORE applying -> apply must fail 409 & roll back cleanly!
  await Section.updateOne({ _id: c1LabLast._id }, { $set: { assignedCount: 1 } });
  const failedApply = await api(advisor, `/${s1._id}/auto-schedule/apply`, 'POST', {
    termId: String(termId),
    expectedDraftVersion: preview.body.draftVersion,
    coursesToAdd: preview.body.coursesToAdd,
    assignments: topOption.assignments.map((a) => ({ courseId: a.courseId, sections: a.sections })),
  });
  assert.equal(failedApply.status, 409, JSON.stringify(failedApply.body));
  assert.equal(await Schedule.countDocuments({ student: s1._id, term: termId }), 0, 'rolled back draft creation');
  assert.equal((await Section.findById(c1Lec._id)).assignedCount, 5, 'rolled back seat counts');

  // 4. With c1LabLast still full, preview falls back to best-effort partial fill (4 of 5 slots).
  const partialPreview = await api(advisor, `/${s1._id}/auto-schedule/preview`, 'POST', {
    termId: String(termId),
    courseMode: 'auto_fill',
  });
  assert.equal(partialPreview.status, 200);
  assert.equal(partialPreview.body.completeFound, false);
  assert.equal(partialPreview.body.alternatives[0].isPartial, true);
  assert.equal(partialPreview.body.alternatives[0].assignedCount, 4);
  assert.equal(partialPreview.body.alternatives[0].requiredCount, 5);
  assert.equal(partialPreview.body.alternatives[0].unassignedComponents[0].componentType, 'lab');

  // Apply the partial timetable -> creates draft (201) and reserves 4 seats.
  const partialApply = await api(advisor, `/${s1._id}/auto-schedule/apply`, 'POST', {
    termId: String(termId),
    expectedDraftVersion: partialPreview.body.draftVersion,
    coursesToAdd: partialPreview.body.coursesToAdd,
    assignments: partialPreview.body.alternatives[0].assignments.map((a) => ({ courseId: a.courseId, sections: a.sections })),
  });
  assert.equal(partialApply.status, 201, JSON.stringify(partialApply.body));
  assert.equal(partialApply.body.assignedCount, 4);
  assert.equal(partialApply.body.unassignedCount, 1);
  assert.equal((await Section.findById(c1Lec._id)).assignedCount, 6);

  // 5. Existing manual slot workflow still works seamlessly on the auto-created draft!
  await Section.updateOne({ _id: c1LabLast._id }, { $set: { assignedCount: 0 } });
  const c1Item = partialApply.body.schedule.items.find((i) => i.courseCode === c1.course.code);
  const manualAssign = await api(
    advisor,
    `/${partialApply.body.scheduleId}/items/${c1Item.id}/slots/lab`,
    'PUT',
    { sectionId: String(c1LabLast._id) },
  );
  assert.equal(manualAssign.status, 200, JSON.stringify(manualAssign.body));
  assert.equal((await Section.findById(c1LabLast._id)).assignedCount, 1);

  // 6. Locked slot preservation on existing draft + stale draftVersion protection.
  const lockPreview = await api(advisor, `/${s1._id}/auto-schedule/preview`, 'POST', {
    termId: String(termId),
    scheduleId: String(partialApply.body.scheduleId),
    courseMode: 'draft',
    lockedSlots: [{ courseId: String(c1.course._id), type: 'tutorial', sectionId: String(c1TutMon._id) }],
  });
  assert.equal(lockPreview.status, 200, JSON.stringify(lockPreview.body));
  assert.equal(lockPreview.body.completeFound, true);
  lockPreview.body.alternatives.forEach((alt) => {
    const c1Alt = alt.assignments.find((a) => a.courseId === String(c1.course._id));
    assert.equal(c1Alt.sections.tutorial, String(c1TutMon._id));
  });

  // Stale draftVersion is rejected with 409.
  const staleApply = await api(advisor, `/${s1._id}/auto-schedule/apply`, 'POST', {
    termId: String(termId),
    scheduleId: String(partialApply.body.scheduleId),
    expectedDraftVersion: 'stale-version-token',
    assignments: lockPreview.body.alternatives[0].assignments.map((a) => ({ courseId: a.courseId, sections: a.sections })),
  });
  assert.equal(staleApply.status, 409);

  // Valid locked apply succeeds and swaps tutorial seat cleanly without double-counting kept seats.
  const lockApply = await api(advisor, `/${s1._id}/auto-schedule/apply`, 'POST', {
    termId: String(termId),
    scheduleId: String(partialApply.body.scheduleId),
    expectedDraftVersion: lockPreview.body.draftVersion,
    lockedSlots: [{ courseId: String(c1.course._id), type: 'tutorial', sectionId: String(c1TutMon._id) }],
    assignments: lockPreview.body.alternatives[0].assignments.map((a) => ({ courseId: a.courseId, sections: a.sections })),
  });
  assert.equal(lockApply.status, 200, JSON.stringify(lockApply.body));
  assert.equal((await Section.findById(c1TutMon._id)).assignedCount, 1);
  assert.equal((await Section.findById(c1TutSun._id)).assignedCount, 0);
  assert.equal((await Section.findById(c1TutThu._id)).assignedCount, 0);
  assert.equal((await Section.findById(c1LabLast._id)).assignedCount, 1);
  assert.equal((await Section.findById(c1Lec._id)).assignedCount, 6);
  assert.equal((await Section.findById(c2Lec._id)).assignedCount, 3);
  assert.equal((await Section.findById(c2TutWed._id)).assignedCount, 1);
});
