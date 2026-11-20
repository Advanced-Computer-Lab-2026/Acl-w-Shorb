// Req 75-78 over HTTP: view a course's slots, assign / change / remove a slot in an advising draft.
// Runs against the developer's own usms_* database (MONGO_URI) in a throwaway term it creates (advising open),
// and removes everything it creates.
//   SLOT_CHANGE_INTEGRATION=1 node --test src/controllers/advisingSlot.integration.test.js
import 'dotenv/config';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import mongoose from 'mongoose';
import app from '../app.js';
import {
  AcademicTerm, Course, CourseOffering, Schedule, Section, Staff, Student,
} from '../models/index.js';
import { setAuthCookie } from '../utils/tokens.js';

const DAY = 24 * 60 * 60 * 1000;

test('R75–78 view, assign, change and remove advising slots with clash and seat safety', {
  skip: process.env.SLOT_CHANGE_INTEGRATION !== '1', timeout: 120000,
}, async (t) => {
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 15000 });
  if (!mongoose.connection.name.startsWith('usms_')) throw new Error('Run this test only against your own usms_* database');

  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const api = async (user, path, method = 'GET', body) => {
    let cookie;
    setAuthCookie({ cookie: (name, value) => { cookie = `${name}=${value}`; } }, user);
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/schedule${path}`, {
      method, headers: { cookie, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined,
    });
    return { status: response.status, body: await response.json() };
  };

  // ---- fixtures (unique names, all removed in t.after) ----
  const tag = randomBytes(3).toString('hex');
  const number = parseInt(tag, 16);
  const created = { users: [], courses: [], offerings: [], term: null };
  t.after(async () => {
    const users = created.users;
    await Schedule.collection.deleteMany({ student: { $in: users } });
    await Section.collection.deleteMany({ offering: { $in: created.offerings } });
    await CourseOffering.collection.deleteMany({ _id: { $in: created.offerings } });
    await Course.collection.deleteMany({ _id: { $in: created.courses } });
    await Student.collection.deleteMany({ _id: { $in: users } });
    if (created.term) await AcademicTerm.collection.deleteOne({ _id: created.term });
    await mongoose.disconnect(); // last: hooks run in the order they were added
  });

  // Inserted directly: a test-only term far in the future with advising open (skips the Req 16 date rules).
  const year = 2100 + (number % 800);
  const { insertedId: termId } = await AcademicTerm.collection.insertOne({
    academicYear: `${year}/${year + 1}`, season: 'winter', name: `Slot test ${tag}`, isCurrent: false, timezone: 'Africa/Cairo',
    termStart: new Date(Date.now() - DAY), termEnd: new Date(Date.now() + 60 * DAY),
    teachingStart: new Date(Date.now() - DAY), teachingEnd: new Date(Date.now() + 50 * DAY),
    advisingDeadline: new Date(Date.now() + 7 * DAY), swapDeadline: new Date(Date.now() + 7 * DAY),
  });
  created.term = termId;

  const staff = async (name, role, isMember = true) => {
    const user = await Staff.create({ fullName: `${name} ${tag}`, email: `${name}.${tag}@guc.edu.eg`, role, passwordHash: 'test', advising: { isMember } });
    created.users.push(user._id);
    return user;
  };
  const advisor = await staff('slot.advisor', 'advisor');
  const advisorOut = await staff('slot.advisor.out', 'advisor', false);
  const coordinator = await staff('slot.coordinator', 'coordinator');

  const codeBase = 100 + (number % 800);
  const makeCourse = async (code, contactHours) => {
    const course = await Course.create({ code: `ZSLT ${code}`, name: `Slot assign ${tag} ${code}`, creditHours: 4, contactHours, courseType: 'core', offeringSeasons: ['winter'] });
    const offering = await CourseOffering.create({ course: course._id, courseCode: course.code, term: termId, status: 'published' });
    created.courses.push(course._id);
    created.offerings.push(offering._id);
    return { course, offering };
  };
  const slot = (c, type, groupNumber, day, startMinute, capacity, assignedCount = 0) => Section.create({
    offering: c.offering._id, term: termId, course: c.course._id, type, groupNumber, capacity, assignedCount,
    meetings: [{ day, startMinute, endMinute: startMinute + 90, room: `R${groupNumber}` }],
  });
  const c1 = await makeCourse(codeBase, { lecture: 2, tutorial: 2, lab: 0 });
  const c2 = await makeCourse(codeBase + 1, { lecture: 2, tutorial: 0, lab: 0 });
  const lecture1 = await slot(c1, 'lecture', 1, 'SUN', 510, 100, 4);
  const tut1 = await slot(c1, 'tutorial', 1, 'MON', 510, 20);
  const tut2 = await slot(c1, 'tutorial', 2, 'TUE', 600, 20);
  const tutClash = await slot(c1, 'tutorial', 3, 'WED', 540, 20);   // overlaps c2's lecture
  const tutFull = await slot(c1, 'tutorial', 4, 'THU', 510, 1, 1);  // no seat left
  const tutLast = await slot(c1, 'tutorial', 5, 'THU', 690, 1);     // exactly one seat left
  const lecture2 = await slot(c2, 'lecture', 1, 'WED', 510, 100, 4);

  const makeStudent = async (n) => {
    const student = await Student.create({
      fullName: `Slot Assign ${tag} ${n}`, email: `slot.assign.${tag}.${n}@student.guc.edu.eg`,
      studentId: `97-${String(number % 10000).padStart(4, '0')}${n}`, passwordHash: 'test', studentType: 'advising',
      major: 'CS', currentSemester: 5, assignedAdvisor: advisor._id,
    });
    created.users.push(student._id);
    const schedule = await Schedule.create({
      student: student._id, studentId: student.studentId, term: termId, kind: 'advising', state: 'draft',
      credit: { standardAllowance: 30 },
      items: [
        { course: c1.course._id, courseCode: c1.course.code, creditHours: 4, offering: c1.offering._id, source: 'eligible', sections: { lecture: lecture1._id } },
        { course: c2.course._id, courseCode: c2.course.code, creditHours: 4, offering: c2.offering._id, source: 'eligible', sections: { lecture: lecture2._id } },
      ],
    });
    return { student, schedule, path: `/${schedule._id}/items/${schedule.items[0]._id}/slots` };
  };
  const seats = async (section) => (await Section.findById(section._id)).assignedCount;
  const tutorialOf = async (s) => String((await Schedule.findById(s.schedule._id)).items[0].sections.tutorial ?? '');
  const s1 = await makeStudent(1);
  const put = (user, s, type, sectionId) => api(user, `${s.path}/${type}`, 'PUT', { sectionId: sectionId && String(sectionId) });

  // ---- Req 75: view ----
  assert.equal((await api(s1.student, s1.path)).status, 403, 'students cannot manage slots');
  assert.equal((await api(advisorOut, s1.path)).status, 403, 'advisor outside the advising system');
  assert.equal((await api(advisor, `/${s1.schedule._id}/items/${new mongoose.Types.ObjectId()}/slots`)).status, 404);
  const view = await api(advisor, s1.path);
  assert.equal(view.status, 200, JSON.stringify(view.body));
  assert.equal(view.body.editable, true);
  assert.deepEqual(view.body.components.map((c) => c.type), ['lecture', 'tutorial'], 'components from contact hours');
  const tutorials = view.body.components[1];
  assert.equal(tutorials.assigned, null);
  const byId = Object.fromEntries(tutorials.alternatives.map((a) => [String(a.id), a]));
  assert.equal(Object.keys(byId).length, 5);
  assert.equal(byId[tut1._id].available, true);
  assert.equal(byId[tut1._id].remainingSeats, 20);
  assert.equal(byId[tutClash._id].available, false);
  assert.match(byId[tutClash._id].clashes[0].with, new RegExp(`ZSLT ${codeBase + 1} Lecture 1`));
  assert.equal(byId[tutFull._id].available, false);
  assert.equal(String(view.body.components[0].assigned.id), String(lecture1._id));

  // ---- Req 76: assign, with guards ----
  assert.equal((await put(advisor, s1, 'seminar', tut1._id)).status, 400, 'unknown slot type');
  assert.equal((await put(advisor, s1, 'tutorial')).status, 400, 'slot is required');
  assert.equal((await put(advisor, s1, 'lab', tut1._id)).status, 400, 'course has no lab hours');
  assert.equal((await put(advisor, s1, 'tutorial', lecture1._id)).status, 400, 'wrong component type');
  assert.equal((await put(advisor, s1, 'tutorial', tutClash._id)).status, 409, 'overlapping slots are refused');
  assert.equal((await put(advisor, s1, 'tutorial', tutFull._id)).status, 409, 'full slot is refused');
  assert.equal(await seats(tutFull), 1);
  const assigned = await put(advisor, s1, 'tutorial', tut1._id);
  assert.equal(assigned.status, 200, JSON.stringify(assigned.body));
  assert.equal(assigned.body.action, 'assigned');
  assert.equal(String(assigned.body.components[1].assigned.id), String(tut1._id));
  assert.equal(await seats(tut1), 1);
  assert.equal(await tutorialOf(s1), String(tut1._id));
  assert.equal((await put(advisor, s1, 'tutorial', tut1._id)).status, 400, 'already assigned');

  // ---- Req 77: change ----
  const changed = await put(coordinator, s1, 'tutorial', tut2._id);
  assert.equal(changed.status, 200, JSON.stringify(changed.body));
  assert.equal(changed.body.action, 'changed');
  assert.deepEqual([await seats(tut1), await seats(tut2)], [0, 1], 'old seat released, new seat taken');
  assert.equal(await tutorialOf(s1), String(tut2._id));

  // ---- Req 78: remove ----
  const removed = await api(advisor, `${s1.path}/tutorial`, 'DELETE');
  assert.equal(removed.status, 200, JSON.stringify(removed.body));
  assert.equal(removed.body.action, 'removed');
  assert.equal(await seats(tut2), 0);
  assert.equal(await tutorialOf(s1), '');
  assert.equal((await api(advisor, `${s1.path}/tutorial`, 'DELETE')).status, 409, 'nothing to remove');

  // Two staff set the same draft slot at once. The transactions run one after the other (MongoDB retries the
  // one that conflicted), so the second either changes the first's choice (200) or is refused (409);
  // either way the student holds exactly one seat, in the slot the schedule shows.
  const sameDraft = await Promise.all([put(advisor, s1, 'tutorial', tut1._id), put(coordinator, s1, 'tutorial', tut2._id)]);
  assert.ok(sameDraft.every((r) => [200, 409].includes(r.status)) && sameDraft.some((r) => r.status === 200), JSON.stringify(sameDraft.map((r) => r.body)));
  assert.equal(await seats(tut1) + await seats(tut2), 1, 'exactly one seat taken');
  const finalTutorial = await tutorialOf(s1);
  assert.equal(await seats(finalTutorial === String(tut1._id) ? tut1 : tut2), 1, 'the seat belongs to the assigned slot');

  // ---- the same final seat cannot be assigned twice ----
  const s2 = await makeStudent(2);
  const s3 = await makeStudent(3);
  const race = await Promise.all([put(advisor, s2, 'tutorial', tutLast._id), put(coordinator, s3, 'tutorial', tutLast._id)]);
  assert.deepEqual(race.map((r) => r.status).sort(), [200, 409], JSON.stringify(race.map((r) => r.body)));
  assert.equal(await seats(tutLast), 1, 'last seat taken exactly once');

  // ---- only drafts, only before the advising deadline ----
  await Schedule.updateOne({ _id: s3.schedule._id }, { $set: { state: 'ready_for_review' } });
  assert.equal((await put(advisor, s3, 'tutorial', tut1._id)).status, 409, 'ready-for-review schedule is read-only');
  const readOnly = await api(advisor, s3.path);
  assert.equal(readOnly.status, 200);
  assert.equal(readOnly.body.editable, false);
  await AcademicTerm.collection.updateOne({ _id: termId }, { $set: { advisingDeadline: new Date(Date.now() - DAY) } });
  assert.equal((await put(advisor, s2, 'tutorial', tut1._id)).status, 403, 'blocked after the advising deadline');
  assert.equal((await api(advisor, `${s2.path}/tutorial`, 'DELETE')).status, 403);
  assert.equal(await seats(tutLast), 1, 'blocked actions change no seats');
});
