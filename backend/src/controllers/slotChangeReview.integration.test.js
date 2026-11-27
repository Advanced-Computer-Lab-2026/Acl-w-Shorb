import 'dotenv/config';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import mongoose from 'mongoose';
import app from '../app.js';
import { processAdvisingSchedule } from '../services/scheduleProcessingService.js';
import models, { AcademicTerm, Course, CourseOffering, Schedule, Section, SlotChangeRequest, Staff, Student } from '../models/index.js';
import { setAuthCookie } from '../utils/tokens.js';

test('R40–46 request review and the R81 slot-change/processing race', {
  skip: process.env.SLOT_CHANGE_INTEGRATION !== '1', timeout: 120000,
}, async (t) => {
  const dbName = `acl_slot_review_test_${randomBytes(8).toString('hex')}`;
  await mongoose.connect(process.env.MONGO_URI, { dbName, serverSelectionTimeoutMS: 15000 });
  t.after(async () => {
    if (mongoose.connection.name !== dbName || !dbName.startsWith('acl_slot_review_test_')) throw new Error('Refusing to drop another database');
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });
  await Promise.all([...new Set(Object.values(models))].map((model) => model.init()));
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'isolated-slot-review-tests';
  t.after(() => { if (previousSecret === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = previousSecret; });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const api = async (user, path = '', method = 'GET', body) => {
    let cookie;
    setAuthCookie({ cookie: (name, value) => { cookie = `${name}=${value}`; } }, user);
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/slot-change-requests${path}`, {
      method, headers: { cookie, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined,
    });
    return { status: response.status, body: await response.json() };
  };
  // Test-only relative dates keep the registration window open regardless of when the test runs.
  const { insertedId: termId } = await AcademicTerm.collection.insertOne({
    academicYear: '2090/2091', season: 'winter', name: 'Slot test term', isCurrent: true,
    termStart: new Date(Date.now() - 86400000), termEnd: new Date(Date.now() + 86400000 * 60),
    advisingDeadline: new Date(Date.now() + 86400000),
  });
  const makeStaff = (name, role) => Staff.create({ fullName: name, email: `${name}@guc.edu.eg`, role, passwordHash: 'test', advising: { isMember: true } });
  const advisorA = await makeStaff('advisor.a', 'advisor');
  const advisorB = await makeStaff('advisor.b', 'advisor');
  const coordinator = await makeStaff('coordinator', 'coordinator');
  const course = await Course.create({ code: 'CSEN 501', name: 'Slot test course', creditHours: 4, courseType: 'core', offeringSeasons: ['winter'] });
  const offering = await CourseOffering.create({ course: course._id, courseCode: course.code, term: termId, status: 'published' });
  const section = await Section.create({ offering: offering._id, term: termId, course: course._id, type: 'tutorial', groupNumber: 1,
    meetings: [{ day: 'MON', startMinute: 495, endMinute: 585, room: 'C1' }], capacity: 20, assignedCount: 2 });
  const makeStudent = async (number, advisor) => {
    const student = await Student.create({ fullName: `Slot Student ${number}`, email: `slot${number}@student.guc.edu.eg`, studentId: `64-1234${number}`,
      passwordHash: 'test', studentType: 'advising', major: 'CS', currentSemester: 5, assignedAdvisor: advisor._id, workflow: { term: termId } });
    const schedule = await Schedule.create({ student: student._id, studentId: student.studentId, term: termId, kind: 'advising', state: 'ready_for_review',
      credit: { standardAllowance: 30 },
      items: [{ course: course._id, courseCode: course.code, creditHours: 4, offering: offering._id, source: 'eligible', state: 'active', sections: { tutorial: section._id } }] });
    return { student, schedule };
  };
  const a = await makeStudent(1, advisorA);
  const b = await makeStudent(2, advisorB);
  const submit = (fixture) => api(fixture.student, '', 'POST', { scheduleItemId: String(fixture.schedule.items[0]._id), componentType: 'tutorial', preferenceNote: 'Prefer a later group' });
  const requestA = await submit(a);
  const requestB = await submit(b);
  assert.equal(requestA.status, 201, JSON.stringify(requestA.body));
  assert.equal(requestB.status, 201, JSON.stringify(requestB.body));
  assert.equal((await submit(a)).status, 409);
  const mine = await api(advisorA);
  assert.equal(mine.status, 200);
  assert.deepEqual(mine.body.requests.map((r) => r.id), [requestA.body.id]);
  assert.equal((await api(advisorB, `/${requestA.body.id}`)).status, 404);
  assert.equal((await api(coordinator)).body.total, 2);
  const filtered = await api(coordinator, `?advisor=${advisorA._id}&course=${course._id}&status=pending&search=64-12341`);
  assert.equal(filtered.body.total, 1);
  assert.equal((await api(coordinator, '?search=%28')).body.total, 0);
  assert.equal((await api(a.student)).status, 403);
  assert.equal((await api(b.student, `/${requestA.body.id}/withdraw`, 'PATCH')).status, 404);
  const withdrawn = await api(a.student, `/${requestA.body.id}/withdraw`, 'PATCH');
  assert.equal(withdrawn.status, 200, JSON.stringify(withdrawn.body));
  assert.equal(withdrawn.body.status, 'withdrawn');
  assert.equal((await api(a.student, `/${requestA.body.id}/withdraw`, 'PATCH')).status, 409);
  assert.equal((await SlotChangeRequest.findById(requestA.body.id)).history.at(-1).to, 'withdrawn');
  assert.equal((await api(a.student, '/mine')).body.length, 1);
  await Student.updateOne({ _id: a.student._id }, { $set: { assignedAdvisor: advisorB._id } });
  assert.equal((await api(advisorA, `/${requestA.body.id}`)).status, 404);
  assert.equal((await api(advisorB, `/${requestA.body.id}`)).status, 200);
  assert.equal((await Section.findById(section._id)).assignedCount, 2);

  // Repeated meetings are separate request targets, not an entire section.
  const secondMeetingId = new mongoose.Types.ObjectId();
  await Section.updateOne({ _id: section._id }, { $push: { meetings: {
    _id: secondMeetingId, day: 'TUE', startMinute: 600, endMinute: 690, room: 'C2',
  } } });
  const submitMeeting = (fixture, meetingId) => api(fixture.student, '', 'POST', {
    scheduleItemId: String(fixture.schedule.items[0]._id), componentType: 'tutorial', meetingId: String(meetingId),
  });
  assert.equal((await submit(a)).status, 400, 'Repeated meetings require an explicit selection');
  const firstId = section.meetings[0]._id;
  const [firstMeeting, secondMeeting] = await Promise.all([submitMeeting(a, firstId), submitMeeting(a, secondMeetingId)]);
  assert.equal(firstMeeting.status, 201, JSON.stringify(firstMeeting.body));
  assert.equal(secondMeeting.status, 201, JSON.stringify(secondMeeting.body));
  assert.equal(secondMeeting.body.currentSlot.meetings.length, 1);
  assert.equal(secondMeeting.body.currentSlot.meetings[0].day, 'TUE');
  assert.equal((await api(coordinator, `/${secondMeeting.body.id}`)).body.currentSlot.meetings.length, 1);
  await api(a.student, `/${secondMeeting.body.id}/withdraw`, 'PATCH');
  const duplicates = await Promise.all([submitMeeting(a, secondMeetingId), submitMeeting(a, secondMeetingId)]);
  assert.deepEqual(duplicates.map((result) => result.status).sort(), [201, 409]);
  assert.equal((await submitMeeting(a, new mongoose.Types.ObjectId())).status, 400);
  // A pre-migration pending request still covers the whole section.
  await SlotChangeRequest.updateOne({ _id: requestB.body.id }, { $unset: { meetingId: '', currentMeeting: '' } });
  assert.equal((await submitMeeting(b, secondMeetingId)).status, 409);

  // Req 81: submission and processing share a write to Schedule inside their transactions. Across
  // either commit order, a pending request cannot coexist with a processed schedule.
  for (let round = 3; round <= 6; round += 1) {
    const racing = await makeStudent(round, advisorA);
    const [requestResult, processingResult] = await Promise.all([
      submit(racing),
      processAdvisingSchedule(racing.schedule._id, coordinator)
        .then((value) => ({ status: 200, body: value }))
        .catch((error) => ({ status: error.status || 500, body: { message: error.message } })),
    ]);
    const pending = await SlotChangeRequest.exists({ schedule: racing.schedule._id, status: 'pending' });
    const processed = (await Schedule.findById(racing.schedule._id).select('state').lean()).state === 'processed';
    assert.ok(!(pending && processed), `round ${round}: pending request with a processed schedule`);
    assert.ok(requestResult.status < 500 && processingResult.status < 500,
      `round ${round}: ${requestResult.status}/${processingResult.status}`);
    assert.ok(requestResult.status === 201 || processingResult.status === 200,
      `round ${round}: neither operation succeeded`);
  }
});
