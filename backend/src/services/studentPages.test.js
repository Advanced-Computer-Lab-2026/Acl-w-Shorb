import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import app from '../app.js';
import { setAuthCookie } from '../utils/tokens.js';
import { User, Student, Course, CourseAttempt, TermStanding, MandatoryCourseRemovalRequest, Schedule, AcademicTerm, SchedulingPreference } from '../models/index.js';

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

for (const role of ['advisor', 'coordinator']) {
  test(`${role} reads latest preferences for the selected student and scheduling term in priority order`, async (t) => {
    const request = await requestFor(t, role);
    t.mock.method(Student, 'findById', (id) => {
      assert.equal(id, studentId);
      return query(student);
    });
    t.mock.method(AcademicTerm, 'findById', (id) => {
      assert.equal(id, termId);
      return query({ _id: termId, name: 'Winter 2026/2027' });
    });
    t.mock.method(AcademicTerm, 'findOne', () => assert.fail('Must use the workflow term, not another current term'));
    let preference = {
      items: [
        { _id: 'second', kind: 'preferred_group', priority: 2, course: { code: 'CSEN 501', name: 'Computer Science' }, componentType: 'tutorial', groupNumber: 3, note: 'Transport' },
        { _id: 'first', kind: 'day_off', priority: 1, day: 'MON' },
      ],
      note: 'Student general note',
      updatedAt: '2026-10-10T08:30:00.000Z',
    };
    t.mock.method(SchedulingPreference, 'findOne', (filter) => {
      assert.deepEqual(filter, { student: studentId, term: termId });
      return query(preference);
    });
    const path = `/students/${studentId}/scheduling-preferences`;
    const response = await request(path);
    assert.equal(response.status, 200);
    assert.equal(response.body.term.id, termId);
    assert.deepEqual(response.body.items.map((item) => item.priority), [1, 2]);
    assert.equal(response.body.items[1].course.code, 'CSEN 501');
    assert.equal(response.body.items[1].note, 'Transport');
    assert.equal(response.body.note, preference.note);
    assert.equal(response.body.updatedAt, preference.updatedAt);
    assert.equal(response.body.canEdit, undefined);

    preference = { items: [{ kind: 'avoided_day', priority: 1, day: 'FRI' }], updatedAt: '2026-10-10T09:30:00.000Z' };
    const refreshed = await request(path);
    assert.deepEqual(refreshed.body.items, preference.items);
    assert.equal(refreshed.body.updatedAt, preference.updatedAt);
  });

  test(`${role} cannot read scheduling preferences for a normal student`, async (t) => {
    const request = await requestFor(t, role);
    t.mock.method(Student, 'findById', () => query({ ...student, studentType: 'normal' }));
    t.mock.method(SchedulingPreference, 'findOne', () => assert.fail('Must not read preferences without access'));
    assert.equal((await request(`/students/${studentId}/scheduling-preferences`)).status, 403);
  });
}

for (const role of ['administrator', 'student']) {
  test(`${role} cannot access staff scheduling preferences directly`, async (t) => {
    const request = await requestFor(t, role);
    t.mock.method(Student, 'findById', () => assert.fail('Must reject role before accessing student data'));
    const path = `/students/${studentId}/scheduling-preferences`;
    assert.equal((await request(path)).status, 403);
    assert.equal((await request(path, false)).status, 401);
  });
}

test('preferences return useful errors for invalid, missing students and missing workflow terms', async (t) => {
  const request = await requestFor(t, 'coordinator');
  let selected = null;
  t.mock.method(Student, 'findById', () => query(selected));
  assert.equal((await request('/students/bad-id/scheduling-preferences')).status, 400);
  assert.equal((await request(`/students/${studentId}/scheduling-preferences`)).status, 404);
  selected = student;
  t.mock.method(AcademicTerm, 'findById', () => query(null));
  assert.equal((await request(`/students/${studentId}/scheduling-preferences`)).status, 404);
});

test('a student without preferences or a schedule gets an empty response for the current term', async (t) => {
  const request = await requestFor(t, 'advisor');
  t.mock.method(Student, 'findById', () => query({ ...student, workflow: {} }));
  t.mock.method(AcademicTerm, 'findOne', (filter) => {
    assert.deepEqual(filter, { isCurrent: true });
    return query({ _id: termId, name: 'Winter 2026/2027' });
  });
  t.mock.method(SchedulingPreference, 'findOne', (filter) => {
    assert.deepEqual(filter, { student: studentId, term: termId });
    return query(null);
  });
  t.mock.method(Schedule, 'findOne', () => assert.fail('A schedule is not required to view preferences'));
  const response = await request(`/students/${studentId}/scheduling-preferences`);
  assert.equal(response.status, 200);
  assert.deepEqual(response.body, { term: { id: termId, name: 'Winter 2026/2027' }, items: [], note: '', updatedAt: null });
});

test('an emptied submission retains its note and last update time', async (t) => {
  const request = await requestFor(t, 'coordinator');
  t.mock.method(Student, 'findById', () => query(student));
  t.mock.method(AcademicTerm, 'findById', () => query({ _id: termId }));
  const submission = { items: [], note: 'No particular preferences', updatedAt: '2026-10-10T09:30:00.000Z' };
  t.mock.method(SchedulingPreference, 'findOne', () => query(submission));
  const response = await request(`/students/${studentId}/scheduling-preferences`);
  assert.equal(response.status, 200);
  assert.deepEqual(response.body.items, []);
  assert.equal(response.body.note, submission.note);
  assert.equal(response.body.updatedAt, submission.updatedAt);
});

test('no active term returns an empty preferences view without fetching another term submission', async (t) => {
  const request = await requestFor(t, 'advisor');
  t.mock.method(Student, 'findById', () => query({ ...student, workflow: {} }));
  t.mock.method(AcademicTerm, 'findOne', () => query(null));
  t.mock.method(SchedulingPreference, 'findOne', () => assert.fail('Never fetch preferences without a term'));
  const response = await request(`/students/${studentId}/scheduling-preferences`);
  assert.equal(response.status, 200);
  assert.deepEqual(response.body, { term: null, items: [], note: '', updatedAt: null });
});
