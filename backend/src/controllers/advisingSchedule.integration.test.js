import 'dotenv/config';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import mongoose from 'mongoose';
import app from '../app.js';
import models, { AcademicTerm, Course, CourseOffering, Schedule, Staff, Student } from '../models/index.js';
import { setAuthCookie } from '../utils/tokens.js';

test('R62/R70 draft creation and eligibility integrate with existing advising storage', {
  skip: process.env.ADVISING_SCHEDULE_INTEGRATION !== '1', timeout: 120000,
}, async (t) => {
  const dbName = `acl_drafts_test_${randomBytes(8).toString('hex')}`;
  await mongoose.connect(process.env.MONGO_URI, { dbName, serverSelectionTimeoutMS: 15000 });
  t.after(async () => {
    if (mongoose.connection.name !== dbName || !dbName.startsWith('acl_drafts_test_')) throw new Error('Refusing to drop another database');
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });
  await Promise.all([...new Set(Object.values(models))].map((model) => model.init()));
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'isolated-advising-draft-tests';
  t.after(() => { if (previousSecret === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = previousSecret; });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const api = async (user, path, method = 'GET') => {
    let cookie;
    setAuthCookie({ cookie: (name, value) => { cookie = `${name}=${value}`; } }, user);
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/schedule${path}`, { method, headers: { cookie } });
    return { status: response.status, body: await response.json() };
  };
  // Test-only dates relative to today; bypass season-window validation for a timeless fixture.
  const { insertedId: termId } = await AcademicTerm.collection.insertOne({
    academicYear: '2090/2091', season: 'winter', name: 'Draft test term', isCurrent: true,
    termStart: new Date(Date.now() - 86400000), termEnd: new Date(Date.now() + 86400000 * 60),
    advisingDeadline: new Date(Date.now() + 86400000), swapDeadline: new Date(Date.now() + 86400000),
  });
  const advisor = await Staff.create({ fullName: 'Advisor', email: 'draft.advisor@guc.edu.eg', role: 'advisor', passwordHash: 'test', advising: { isMember: true } });
  const removed = await Staff.create({ fullName: 'Removed Advisor', email: 'draft.removed@guc.edu.eg', role: 'advisor', passwordHash: 'test', advising: { isMember: false } });
  const student = await Student.create({ fullName: 'Student', email: 'draft.student@student.guc.edu.eg', studentId: '64-12345',
    passwordHash: 'test', studentType: 'advising', major: 'CS', currentSemester: 5, workflow: { term: termId } });
  const course = await Course.create({ code: 'CSEN 501', name: 'Eligible course', creditHours: 4, courseType: 'core',
    placements: [{ major: 'CS', semester: 5 }], offeringSeasons: ['winter'] });
  await CourseOffering.create({ course: course._id, courseCode: course.code, term: termId, status: 'published', eligibleGroups: [{ major: 'CS', semester: 5 }] });
  assert.equal((await api(removed, `/${student._id}/drafts`, 'POST')).status, 403);
  const results = await Promise.all([api(advisor, `/${student._id}/drafts`, 'POST'), api(advisor, `/${student._id}/drafts`, 'POST')]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 201], JSON.stringify(results));
  assert.equal(await Schedule.countDocuments({ student: student._id, term: termId, kind: 'advising', state: 'draft' }), 1);
  const draft = results.find((r) => r.status === 201).body.schedule;
  const resumed = await api(advisor, `/${student._id}/drafts`, 'POST');
  assert.equal(resumed.body.schedule._id, draft._id);
  assert.equal(resumed.body.created, false);
  const eligible = await api(advisor, `/${student._id}/${draft._id}/eligible-courses`);
  assert.equal(eligible.status, 200, JSON.stringify(eligible.body));
  assert.deepEqual(eligible.body.courses.map((c) => c.code), ['CSEN 501']);
});
