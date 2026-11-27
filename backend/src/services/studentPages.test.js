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

async function requestFor(t, role, studentType = 'advising') {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'student-pages-tests-only';
  const user = { _id: role === 'student' ? studentId : staffId, role, ...(role === 'student' ? { studentType } : {}), isActive: true, tokenVersion: 0 };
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

test('normal students cannot use the advising-only academic-history endpoint', async (t) => {
  const request = await requestFor(t, 'student', 'normal');
  assert.equal((await request('/users/me/academic-history')).status, 403);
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
    // Approved removals apply only to their own term (TA, 2026-11-20), so history reads the current term's only.
    t.mock.method(AcademicTerm, 'findOne', (filter) => { assert.deepEqual(filter, { isCurrent: true }); return query({ _id: termId }); });
    t.mock.method(MandatoryCourseRemovalRequest, 'distinct', async (field, filter) => {
      assert.equal(filter.student, studentId);
      assert.equal(String(filter.term), termId);
      return [];
    });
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
    assert.deepEqual(filter.kind, 'advising');
    assert.deepEqual(filter.state, { $in: ['ready_for_review', 'processed'] });
    return query(null);
  });
  assert.equal((await request(`/schedule/${studentId}?scheduleId=${scheduleId}`)).status, 404);
  assert.equal((await request(`/schedule/${staffId}?scheduleId=${scheduleId}`)).status, 403);
});

test('normal students cannot read a review-ready schedule, even by direct API request', async (t) => {
  const request = await requestFor(t, 'student', 'normal');
  t.mock.method(Student, 'findById', () => query({ ...student, studentType: 'normal' }));
  let captured;
  t.mock.method(Schedule, 'findOne', (filter) => { captured = filter; return query(null); });

  assert.equal((await request(`/schedule/${studentId}`)).status, 404);
  assert.deepEqual(captured, {
    student: studentId, term: termId, kind: 'standard', state: { $in: ['processed'] },
  });
});

test('registered courses use the same subtype-specific schedule visibility', async (t) => {
  const request = await requestFor(t, 'student', 'normal');
  t.mock.method(Student, 'findById', () => query({ ...student, studentType: 'normal' }));
  let captured;
  t.mock.method(Schedule, 'findOne', (filter) => { captured = filter; return query(null); });

  const response = await request(`/academicRecord/${studentId}/courses/current`);
  assert.equal(response.status, 200);
  assert.deepEqual(captured, {
    student: studentId, term: termId, kind: 'standard', state: { $in: ['processed'] },
  });
  assert.deepEqual(response.body, { courses: [], totalCreditHours: 0 });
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

test('Req 50: advisor list shows every advising student with advisor, computed status, blocking step and last update', async (t) => {
  const request = await requestFor(t, 'advisor');
  const otherAdvisor = { _id: '000000000000000000000099', fullName: 'Dr. Other', email: 'other@guc.edu.eg' };
  const updatedAt = '2026-10-09T12:30:00.000Z';
  t.mock.method(Student, 'find', (filter) => {
    assert.deepEqual(filter, { studentType: 'advising' }); // never narrowed to the caller's own students
    return query([
      { ...student, assignedAdvisor: otherAdvisor, advisingReasons: ['probation'], workflow: { status: 'change_request_pending', blockingStep: 'slot_change_decision', pendingRequestTypes: ['slot_change'], updatedAt } },
      { ...student, _id: '000000000000000000000005', studentId: '61-1234', assignedAdvisor: null, workflow: {} },
    ]);
  });
  const { status, body } = await request('/students');
  assert.equal(status, 200);
  assert.equal(body.count, 2);
  const [first, second] = body.data;
  assert.equal(first.assignedAdvisor.fullName, 'Dr. Other');
  assert.equal(first.workflowStatus, 'change_request_pending');
  assert.equal(first.blockingStep, 'slot_change_decision');
  assert.deepEqual(first.pendingRequestTypes, ['slot_change']);
  assert.deepEqual(first.advisingReasons, ['probation']);
  assert.equal(first.lastUpdate, updatedAt);
  assert.match(first.studentId, /^\d{2}-\d{4,5}$/);
  // No workflow yet: shown as Not Started, waiting on the advisor's draft, never blank.
  assert.equal(second.assignedAdvisor, null);
  assert.equal(second.workflowStatus, 'not_started');
  assert.equal(second.blockingStep, 'advisor_build_draft');
  assert.equal(second.lastUpdate, null);
});

test('Req 51, 52: search and filters reach the query combined; a bad filter value is a 400 with a message', async (t) => {
  const request = await requestFor(t, 'advisor');
  let filter;
  t.mock.method(Student, 'find', (value) => { filter = value; return query([]); });
  const advisorId = '000000000000000000000099';
  const ok = await request(`/students?search=64-12345&advisor=${advisorId}&major=CS&advisingReason=probation&status=ready_for_student_review&pendingRequestType=slot_change`);
  assert.equal(ok.status, 200);
  assert.equal(filter.$or.length, 3);
  assert.equal(filter.assignedAdvisor, advisorId);
  assert.equal(filter.major, 'CS');
  assert.equal(filter.advisingReasons, 'probation');
  assert.equal(filter['workflow.status'], 'ready_for_student_review');
  assert.equal(filter['workflow.pendingRequestTypes'], 'slot_change');
  const bad = await request('/students?status=finished');
  assert.equal(bad.status, 400);
  assert.match(bad.body.message, /Workflow status must be one of/);
});

test('Req 53: the opened advising student includes advising reasons, advisor and computed workflow', async (t) => {
  const request = await requestFor(t, 'advisor');
  t.mock.method(Student, 'findById', () => query({
    ...student, advisingReasons: ['transfer'], assignedAdvisor: { _id: '000000000000000000000099', fullName: 'Dr. Other' }, workflow: {},
  }));
  const { status, body } = await request(`/students/${studentId}`);
  assert.equal(status, 200);
  assert.deepEqual(body.data.advisingReasons, ['transfer']);
  assert.equal(body.data.assignedAdvisor.fullName, 'Dr. Other');
  assert.equal(body.data.calculatedStatus, 'not_started');
  assert.equal(body.data.calculatedBlockingStep, 'advisor_build_draft');
});

for (const role of ['advisor', 'coordinator', 'administrator']) {
  test(`Req 52: ${role} gets advisor filter options — advising members, plus removed advisors who still have students`, async (t) => {
    const request = await requestFor(t, role);
    const member = { _id: '000000000000000000000011', fullName: 'Dr. Member', advising: { isMember: true } };
    const removed = { _id: '000000000000000000000012', fullName: 'Dr. Removed', advising: { isMember: false } };
    t.mock.method(Student, 'distinct', async (field, filter) => {
      assert.equal(field, 'assignedAdvisor');
      assert.deepEqual(filter, { studentType: 'advising', assignedAdvisor: { $ne: null } });
      return [removed._id];
    });
    t.mock.method(User, 'find', (filter) => {
      assert.equal(filter.role, 'advisor');
      // Never-members with no students (e.g. a new account, test fixtures) are excluded by the query itself.
      assert.deepEqual(filter.$or, [{ 'advising.isMember': true }, { _id: { $in: [removed._id] } }]);
      return query([member, removed]);
    });
    const { status, body } = await request('/students/advisor-options');
    assert.equal(status, 200);
    assert.deepEqual(body.advisors, [
      { id: member._id, fullName: 'Dr. Member', inAdvising: true, hasAssignedStudents: false },
      { id: removed._id, fullName: 'Dr. Removed', inAdvising: false, hasAssignedStudents: true },
    ]);
  });
}

test('advisor filter options are not available to students or anonymous callers', async (t) => {
  const request = await requestFor(t, 'student');
  t.mock.method(Student, 'distinct', () => assert.fail('must reject before querying'));
  assert.equal((await request('/students/advisor-options')).status, 403);
  assert.equal((await request('/students/advisor-options', false)).status, 401);
});

test('Req 6: a normal student without a group shows no status in the directory', async (t) => {
  const request = await requestFor(t, 'coordinator');
  t.mock.method(Student, 'find', () => query([{ ...student, studentType: 'normal', workflow: {} }]));
  const { body } = await request('/students');
  assert.equal(body.data[0].workflowStatus, null);
  assert.equal(body.data[0].blockingStep, null);
});
