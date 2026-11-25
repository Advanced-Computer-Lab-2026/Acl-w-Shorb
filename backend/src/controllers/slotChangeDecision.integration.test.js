// Req 47 + 48 over HTTP: compare alternatives, approve (seats, clashes, races), reject.
// Runs against the developer's own usms_* database (MONGO_URI) in its current term and removes everything it creates.
//   SLOT_CHANGE_INTEGRATION=1 node --test src/controllers/slotChangeDecision.integration.test.js
import 'dotenv/config';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import mongoose from 'mongoose';
import app from '../app.js';
import {
  AcademicTerm, Course, CourseOffering, Notification, Schedule, ScheduleActivity, Section, SlotChangeRequest, Staff, Student,
} from '../models/index.js';
import { setAuthCookie } from '../utils/tokens.js';

test('R47–48 compare alternatives, approve with seat + clash checks, reject', {
  skip: process.env.SLOT_CHANGE_INTEGRATION !== '1', timeout: 120000,
}, async (t) => {
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 15000 });
  if (!mongoose.connection.name.startsWith('usms_')) throw new Error('Run this test only against your own usms_* database');
  const term = await AcademicTerm.findOne({ isCurrent: true }).lean();
  assert.ok(term, 'Seed the database first: no current term');

  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const api = async (user, path, method = 'GET', body) => {
    let cookie;
    setAuthCookie({ cookie: (name, value) => { cookie = `${name}=${value}`; } }, user);
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/slot-change-requests${path}`, {
      method, headers: { cookie, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined,
    });
    return { status: response.status, body: await response.json() };
  };

  // ---- fixtures (unique names, all removed in t.after) ----
  const tag = randomBytes(3).toString('hex');
  const codeBase = 100 + (parseInt(tag, 16) % 800); // ZTST 1xx-8xx, unique per run
  const created = { users: [], courses: [], offerings: [] };
  t.after(async () => {
    const users = created.users;
    await SlotChangeRequest.collection.deleteMany({ student: { $in: users } });
    await Schedule.collection.deleteMany({ student: { $in: users } });
    await ScheduleActivity.collection.deleteMany({ student: { $in: users } });
    await Notification.collection.deleteMany({ recipient: { $in: users } });
    await Section.collection.deleteMany({ offering: { $in: created.offerings } });
    await CourseOffering.collection.deleteMany({ _id: { $in: created.offerings } });
    await Course.collection.deleteMany({ _id: { $in: created.courses } });
    await Student.collection.deleteMany({ _id: { $in: users } });
    await mongoose.disconnect(); // last: hooks run in the order they were added
  });
  const staff = async (name, role, isMember = true) => {
    const user = await Staff.create({ fullName: `${name} ${tag}`, email: `${name}.${tag}@guc.edu.eg`, role, passwordHash: 'test', advising: { isMember } });
    created.users.push(user._id);
    return user;
  };
  const advisorA = await staff('advisor.a', 'advisor');
  const advisorB = await staff('advisor.b', 'advisor');
  const advisorOut = await staff('advisor.out', 'advisor', false);
  const coordinator = await staff('coordinator', 'coordinator');

  const makeCourse = async (number) => {
    const course = await Course.create({ code: `ZTST ${number}`, name: `Slot decision ${tag} ${number}`, creditHours: 4, courseType: 'core', offeringSeasons: [term.season] });
    const offering = await CourseOffering.create({ course: course._id, courseCode: course.code, term: term._id, status: 'published' });
    created.courses.push(course._id);
    created.offerings.push(offering._id);
    return { course, offering };
  };
  const slot = (c, type, groupNumber, day, startMinute, capacity, assignedCount) => Section.create({
    offering: c.offering._id, term: term._id, course: c.course._id, type, groupNumber, capacity, assignedCount,
    meetings: [{ day, startMinute, endMinute: startMinute + 90, room: `R${groupNumber}` }],
  });
  const c1 = await makeCourse(codeBase);
  const c2 = await makeCourse(codeBase + 1);
  const lecture1 = await slot(c1, 'lecture', 1, 'SUN', 510, 100, 3);
  const tut1 = await slot(c1, 'tutorial', 1, 'MON', 510, 20, 3);    // current slot of every student
  const tutFree = await slot(c1, 'tutorial', 2, 'TUE', 600, 20, 0); // available
  const tutClash = await slot(c1, 'tutorial', 3, 'WED', 540, 20, 0); // overlaps c2's lecture
  const tutFull = await slot(c1, 'tutorial', 4, 'THU', 510, 1, 1);  // no seat left
  const tutLast = await slot(c1, 'tutorial', 5, 'THU', 690, 1, 0);  // exactly one seat left
  const lecture2 = await slot(c2, 'lecture', 1, 'WED', 510, 100, 3);

  const makeStudent = async (n) => {
    const student = await Student.create({
      fullName: `Decision Student ${tag} ${n}`, email: `decision.${tag}.${n}@student.guc.edu.eg`, studentId: `98-${String(parseInt(tag, 16) % 10000).padStart(4, '0')}${n}`,
      passwordHash: 'test', studentType: 'advising', major: 'CS', currentSemester: 5, assignedAdvisor: advisorA._id, workflow: { term: term._id },
    });
    created.users.push(student._id);
    const schedule = await Schedule.create({
      student: student._id, studentId: student.studentId, term: term._id, kind: 'advising', state: 'ready_for_review',
      items: [
        { course: c1.course._id, courseCode: c1.course.code, creditHours: 4, offering: c1.offering._id, source: 'eligible', sections: { lecture: lecture1._id, tutorial: tut1._id } },
        { course: c2.course._id, courseCode: c2.course.code, creditHours: 4, offering: c2.offering._id, source: 'eligible', sections: { lecture: lecture2._id } },
      ],
    });
    const request = (componentType, currentSection) => SlotChangeRequest.create({
      term: term._id, schedule: schedule._id, scheduleItem: schedule.items[0]._id, student: student._id, advisor: advisorA._id,
      course: c1.course._id, courseCode: c1.course.code, componentType, currentSection, preferenceNote: 'Later please',
    });
    return { student, schedule, request };
  };
  const s1 = await makeStudent(1);
  const tutRequest = await s1.request('tutorial', tut1._id);
  const lectureRequest = await s1.request('lecture', lecture1._id);
  const id = String(tutRequest._id);

  // ---- Req 47: compare ----
  assert.equal((await api(advisorB, `/${id}/alternatives`)).status, 404, 'unassigned advisor cannot see it');
  assert.equal((await api(s1.student, `/${id}/alternatives`)).status, 403, 'students cannot review');
  const compare = await api(advisorA, `/${id}/alternatives`);
  assert.equal(compare.status, 200, JSON.stringify(compare.body));
  assert.equal(compare.body.problem, null);
  assert.equal(String(compare.body.current.id), String(tut1._id));
  assert.equal(compare.body.current.remainingSeats, 17);
  const byId = Object.fromEntries(compare.body.alternatives.map((a) => [String(a.id), a]));
  assert.deepEqual(Object.keys(byId).sort(), [tutFree, tutClash, tutFull, tutLast].map((s) => String(s._id)).sort(), 'only other tutorials of the same course');
  assert.equal(byId[tutFree._id].available, true);
  assert.equal(byId[tutClash._id].available, false);
  assert.equal(byId[tutClash._id].clashes[0].with, `ZTST ${codeBase + 1} Lecture 1`);
  assert.equal(byId[tutFull._id].remainingSeats, 0);
  assert.equal(byId[tutFull._id].available, false);
  assert.equal((await api(coordinator, `/${id}/alternatives`)).status, 200, 'coordinator sees every request');

  // ---- Req 48: approval guards ----
  const approve = (user, requestId, body) => api(user, `/${requestId}/approve`, 'PATCH', body);
  assert.equal((await approve(advisorA, id, {})).status, 400, 'replacement is required');
  assert.equal((await approve(advisorA, id, { approvedSectionId: String(tut1._id) })).status, 400, 'must differ from current');
  assert.equal((await approve(advisorA, id, { approvedSectionId: String(lecture1._id) })).status, 400, 'must be the same component type');
  assert.equal((await approve(advisorA, id, { approvedSectionId: String(tutClash._id) })).status, 409, 'clash is revalidated');
  assert.equal((await approve(advisorA, id, { approvedSectionId: String(tutFull._id) })).status, 409, 'capacity is revalidated');
  assert.equal((await approve(advisorOut, id, { approvedSectionId: String(tutFree._id) })).status, 403, 'advisor outside the advising system');
  assert.equal((await approve(advisorA, id, { approvedSectionId: String(tutFree._id), responseNote: 'x'.repeat(2001) })).status, 400);
  assert.equal((await Section.findById(tut1._id)).assignedCount, 3, 'failed approvals change no seats');

  // Two reviewers approve the same request at once: exactly one wins.
  const [first, second] = await Promise.all([
    approve(advisorA, id, { approvedSectionId: String(tutFree._id), responseNote: 'Moved to Tuesday' }),
    approve(coordinator, id, { approvedSectionId: String(tutFree._id) }),
  ]);
  assert.deepEqual([first.status, second.status].sort(), [200, 409], JSON.stringify([first.body, second.body]));
  assert.equal((await Section.findById(tut1._id)).assignedCount, 2, 'old seat released once');
  assert.equal((await Section.findById(tutFree._id)).assignedCount, 1, 'new seat taken once');
  const schedule = await Schedule.findById(s1.schedule._id);
  assert.equal(String(schedule.items[0].sections.tutorial), String(tutFree._id), 'schedule updated');
  assert.equal(schedule.state, 'ready_for_review', 'schedule stays Ready for Student Review');
  const approved = await SlotChangeRequest.findById(id);
  assert.equal(approved.status, 'approved');
  assert.equal(String(approved.approvedSection), String(tutFree._id));
  assert.equal(approved.history.at(-1).to, 'approved');
  assert.equal(await ScheduleActivity.countDocuments({ student: s1.student._id, action: 'slot_change_applied' }), 1);
  assert.equal(await Notification.countDocuments({ recipient: s1.student._id, type: 'slot_change_decided' }), 1);
  const approvalNotice = await Notification.findOne({ recipient: s1.student._id, type: 'slot_change_decided' }).lean();
  assert.ok(approvalNotice.dedupeKey, 'approval uses the shared duplicate protection');
  assert.equal(approvalNotice.link, '/student/slot-changes/new?tab=history');
  // The lecture request is still pending, so the student stays Change Request Pending.
  assert.equal((await Student.findById(s1.student._id)).workflow.status, 'change_request_pending');

  // ---- Req 48: reject ----
  const lectureId = String(lectureRequest._id);
  const rejected = await api(advisorA, `/${lectureId}/reject`, 'PATCH', { responseNote: 'No other lecture fits' });
  assert.equal(rejected.status, 200, JSON.stringify(rejected.body));
  assert.equal((await api(advisorA, `/${lectureId}/reject`, 'PATCH', {})).status, 409, 'already decided');
  assert.equal((await approve(advisorA, lectureId, { approvedSectionId: String(lecture1._id) })).status, 409);
  const rejectedDoc = await SlotChangeRequest.findById(lectureId);
  assert.equal(rejectedDoc.status, 'rejected');
  assert.equal(rejectedDoc.responseNote, 'No other lecture fits');
  const rejectionNotice = await Notification.findOne({ recipient: s1.student._id, 'entity.id': rejectedDoc._id }).lean();
  assert.match(rejectionNotice.message, /rejected.*No other lecture fits/);
  assert.ok(rejectionNotice.dedupeKey);
  assert.equal(String((await Schedule.findById(s1.schedule._id)).items[0].sections.lecture), String(lecture1._id), 'reject changes nothing');
  assert.equal((await Student.findById(s1.student._id)).workflow.status, 'ready_for_student_review', 'no pending request left');

  // ---- the same final seat cannot be assigned twice ----
  const s2 = await makeStudent(2);
  const s3 = await makeStudent(3);
  const [r2, r3] = await Promise.all([s2.request('tutorial', tut1._id), s3.request('tutorial', tut1._id)]);
  const race = await Promise.all([
    approve(advisorA, r2._id, { approvedSectionId: String(tutLast._id) }),
    approve(coordinator, r3._id, { approvedSectionId: String(tutLast._id) }),
  ]);
  assert.deepEqual(race.map((r) => r.status).sort(), [200, 409], JSON.stringify(race.map((r) => r.body)));
  assert.equal((await Section.findById(tutLast._id)).assignedCount, 1, 'last seat taken exactly once');
  assert.equal(await SlotChangeRequest.countDocuments({ _id: { $in: [r2._id, r3._id] }, status: 'approved' }), 1);
});
