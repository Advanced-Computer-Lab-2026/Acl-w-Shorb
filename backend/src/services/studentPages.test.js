import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import app from '../app.js';
import { setAuthCookie } from '../utils/tokens.js';
import { User, Student, Course, CourseAttempt, TermStanding, MandatoryCourseRemovalRequest, Schedule } from '../models/index.js';

const studentId = '000000000000000000000001';
const staffId = '000000000000000000000002';
const termId = '000000000000000000000003';
const scheduleId = '000000000000000000000004';
const student = { _id: studentId, fullName: 'Test Student', studentId: '64-12345', studentType: 'advising', major: 'CS', workflow: { term: termId } };

// Real routes, authorization and controllers; database calls stay in memory.
function query(value) {
  return { select() { return this; }, populate() { return this; }, sort() { return this; }, lean: async () => value, exec: async () => value };
}

async function requestFor(t, role) {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'student-pages-tests-only';
  const user = { _id: role === 'student' ? studentId : staffId, role, isActive: true, tokenVersion: 0 };
  t.mock.method(User, 'findById', () => ({ select: async () => user }));
  let cookie;
  setAuthCookie({ cookie: (name, value) => { cookie = `${name}=${value}`; } }, user);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });
  return async (path, authenticated = true) => {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api${path}`, { headers: authenticated ? { cookie } : {} });
    return { status: response.status, body: await response.json() };
  };
}

test('directory rejects anonymous and student callers', async (t) => {
  const request = await requestFor(t, 'student');
  assert.equal((await request('/students', false)).status, 401);
  assert.equal((await request('/students')).status, 403);
  assert.equal((await request(`/students/${studentId}`)).status, 403);
  assert.equal((await request(`/students/${studentId}/academic-history`)).status, 403);
});

test('advisor directory cannot be widened to normal students using query parameters', async (t) => {
  const request = await requestFor(t, 'advisor');
  let filter;
  t.mock.method(Student, 'find', (value) => { filter = value; return query([student]); });
  const response = await request('/students?studentType=normal&major=CS');
  assert.equal(response.status, 200);
  assert.equal(filter.studentType, 'advising');
  assert.equal(filter.major, 'CS');
  assert.equal(response.body.data[0].id, studentId);
});

test('advisor can open another advisor’s advising student but not a normal student', async (t) => {
  const request = await requestFor(t, 'advisor');
  let selected = { ...student, assignedAdvisor: { _id: '000000000000000000000099', fullName: 'Other advisor' } };
  t.mock.method(Student, 'findById', () => query(selected));
  assert.equal((await request(`/students/${studentId}`)).status, 200);
  selected = { ...student, studentType: 'normal' };
  assert.equal((await request(`/students/${studentId}`)).status, 403);
});

for (const role of ['administrator', 'coordinator']) {
  test(`${role} retains directory and normal-student profile access`, async (t) => {
    const request = await requestFor(t, role);
    t.mock.method(Student, 'find', (filter) => { assert.deepEqual(filter, {}); return query([]); });
    t.mock.method(Student, 'findById', () => query({ ...student, studentType: 'normal' }));
    assert.equal((await request('/students')).status, 200);
    assert.equal((await request(`/students/${studentId}`)).status, 200);
  });
}

test('invalid and missing student links return useful errors', async (t) => {
  const request = await requestFor(t, 'coordinator');
  t.mock.method(Student, 'findById', () => query(null));
  assert.equal((await request('/students/not-an-id')).status, 400);
  assert.equal((await request(`/students/${studentId}`)).status, 404);
  assert.equal((await request('/students/not-an-id/academic-history')).status, 400);
  assert.equal((await request(`/students/${studentId}/academic-history`)).status, 404);
});

test('administrator cannot fetch academic history by typing the endpoint directly', async (t) => {
  const request = await requestFor(t, 'administrator');
  assert.equal((await request(`/students/${studentId}/academic-history`)).status, 403);
});

for (const role of ['advisor', 'coordinator']) {
  test(`${role} history uses the selected student, and rejects normal-student history`, async (t) => {
    const request = await requestFor(t, role);
    let selected = student;
    t.mock.method(Student, 'findById', (id) => { assert.equal(id, studentId); return query(selected); });
    t.mock.method(CourseAttempt, 'find', (filter) => { assert.equal(filter.student, studentId); return query([]); });
    t.mock.method(TermStanding, 'find', (filter) => { assert.equal(filter.student, studentId); return query([]); });
    t.mock.method(MandatoryCourseRemovalRequest, 'distinct', async (field, filter) => { assert.equal(filter.student, studentId); return []; });
    t.mock.method(Course, 'find', () => query([]));
    const response = await request(`/students/${studentId}/academic-history`);
    assert.equal(response.status, 200);
    assert.equal(response.body.student.id, student.studentId);
    assert.equal(response.body.student.name, student.fullName);
    selected = { ...student, studentType: 'normal' };
    assert.equal((await request(`/students/${studentId}/academic-history`)).status, 403);
  });
}

test('schedule version selection stays scoped to the selected student and term', async (t) => {
  const request = await requestFor(t, 'coordinator');
  t.mock.method(Student, 'findById', () => query(student));
  let captured;
  let selected = { _id: scheduleId, state: 'draft', kind: 'advising', items: [] };
  t.mock.method(Schedule, 'findOne', (filter) => { captured = filter; return query(selected); });
  const response = await request(`/schedule/${studentId}?scheduleId=${scheduleId}`);
  assert.equal(response.status, 200);
  assert.equal(response.body.scheduleId, scheduleId);
  assert.deepEqual(captured, { student: studentId, term: termId, _id: scheduleId });
  selected = null;
  assert.equal((await request(`/schedule/${studentId}?scheduleId=${scheduleId}`)).status, 404);
  assert.equal((await request(`/schedule/${studentId}?scheduleId=bad-id`)).status, 400);
});

test('student schedule-version requests still apply visibility and ownership checks', async (t) => {
  const request = await requestFor(t, 'student');
  t.mock.method(Student, 'findById', () => query(student));
  t.mock.method(Schedule, 'findOne', (filter) => {
    assert.equal(filter.student, studentId);
    assert.equal(filter._id, scheduleId);
    assert.deepEqual(filter.state, { $in: ['processed', 'ready_for_review'] });
    return query(null);
  });
  assert.equal((await request(`/schedule/${studentId}?scheduleId=${scheduleId}`)).status, 404);
  assert.equal((await request(`/schedule/${staffId}?scheduleId=${scheduleId}`)).status, 403);
});
