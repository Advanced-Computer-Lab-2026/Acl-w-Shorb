// Req 10-15: account status, advisor membership (+ email) and advisor assignment.
// Real routes, authorization and controllers; database calls are mocked in memory.
import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import mongoose from 'mongoose';
import app from '../app.js';
import { setAuthCookie } from '../utils/tokens.js';
import { User, Student, Staff, Notification } from '../models/index.js';

const meId = '000000000000000000000001';
const otherId = '000000000000000000000002';
const advisorId = '000000000000000000000003';
const studentDocId = '000000000000000000000004';

function query(value) {
  return { select() { return this; }, populate() { return this; }, sort() { return this; }, lean: async () => value };
}

async function requestFor(t, role, extra = {}) {
  const previous = { secret: process.env.JWT_SECRET, user: process.env.SMTP_USER, pass: process.env.SMTP_PASS };
  process.env.JWT_SECRET = 'advisor-accounts-tests-only';
  delete process.env.SMTP_USER; // emails are printed instead of sent
  delete process.env.SMTP_PASS;
  t.mock.method(console, 'log', () => {});
  const me = { _id: meId, role, isActive: true, tokenVersion: 0, ...extra };
  t.mock.method(User, 'findById', (id) => ({
    select: async () => (String(id) === meId ? me : null),
  }));
  let cookie;
  setAuthCookie({ cookie: (name, value) => { cookie = `${name}=${value}`; } }, me);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise((resolve, reject) => server.close((e) => (e ? reject(e) : resolve())));
    for (const [key, env] of [['secret', 'JWT_SECRET'], ['user', 'SMTP_USER'], ['pass', 'SMTP_PASS']]) {
      if (previous[key] === undefined) delete process.env[env];
      else process.env[env] = previous[key];
    }
  });
  return async (method, path, body) => {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api${path}`, {
      method,
      headers: { cookie, ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: response.status, body: await response.json() };
  };
}

/* ---------------- Req 10 ---------------- */

test('R10: only administrators list accounts or change their status', async (t) => {
  const request = await requestFor(t, 'coordinator');
  assert.equal((await request('GET', '/users')).status, 403);
  assert.equal((await request('PATCH', `/users/${otherId}/status`, { status: 'inactive' })).status, 403);
});

test('R10: account list filters by role, status and escaped search, and marks the caller', async (t) => {
  const request = await requestFor(t, 'administrator');
  let filter;
  t.mock.method(User, 'find', (value) => {
    filter = value;
    return query([
      { _id: meId, fullName: 'Admin', email: 'admin@guc.edu.eg', role: 'administrator', accountStatus: 'active' },
      { _id: otherId, fullName: 'Sara', email: 's@student.guc.edu.eg', role: 'student', studentId: '58-1', studentType: 'normal', accountStatus: 'inactive' },
    ]);
  });
  const res = await request('GET', '/users?role=student&accountStatus=inactive&search=a.b');
  assert.equal(res.status, 200);
  assert.equal(filter.role, 'student');
  assert.equal(filter.accountStatus, 'inactive');
  assert.equal(filter.$or[0].fullName.source, 'a\\.b');
  assert.equal(res.body.users[0].isSelf, true);
  assert.equal(res.body.users[1].isSelf, false);
  assert.equal(res.body.users[1].studentId, '58-1');
  assert.equal((await request('GET', '/users?role=nope')).status, 400);
  assert.equal((await request('GET', '/users?accountStatus=deleted')).status, 400);
});

test('R10: deactivating keeps the user and records who changed it; own account and no-ops are refused', async (t) => {
  const request = await requestFor(t, 'administrator');
  const target = { _id: otherId, accountStatus: 'active', saved: false, async save() { this.saved = true; } };
  const findById = User.findById;
  t.mock.method(User, 'findById', (id) => (String(id) === otherId ? Promise.resolve(target) : findById(id)));

  assert.equal((await request('PATCH', `/users/${meId}/status`, { status: 'inactive' })).status, 400);
  assert.equal((await request('PATCH', `/users/${otherId}/status`, { status: 'banned' })).status, 400);

  const res = await request('PATCH', `/users/${otherId}/status`, { status: 'inactive' });
  assert.equal(res.status, 200);
  assert.equal(res.body.message, 'Account deactivated');
  assert.equal(target.accountStatus, 'inactive');
  assert.equal(String(target.accountStatusChangedBy), meId);
  assert.ok(target.saved);

  assert.equal((await request('PATCH', `/users/${otherId}/status`, { status: 'inactive' })).status, 409);
});

test('R10: a deactivated user’s existing session is rejected', async (t) => {
  const request = await requestFor(t, 'student', { isActive: false });
  assert.equal((await request('GET', '/users/me')).status, 401);
});

/* ---------------- Req 11-13 ---------------- */

// Runs the transaction callback in memory and records that the session was ended.
function mockTransaction(t) {
  const session = { ended: false, async withTransaction(fn) { return fn(); }, async endSession() { this.ended = true; } };
  t.mock.method(mongoose, 'startSession', async () => session);
  return session;
}

function advisorDoc(overrides = {}) {
  return {
    _id: advisorId,
    fullName: 'Dr. Mona',
    email: 'mona@guc.edu.eg',
    role: 'advisor',
    accountStatus: 'active',
    advising: { isMember: false, history: [] },
    async save() { return this; },
    ...overrides,
  };
}

test('R11: lookup shows the advisor’s full name for a valid GUC email and rejects other domains', async (t) => {
  const request = await requestFor(t, 'coordinator');
  t.mock.method(User, 'findOne', async () => advisorDoc({ accountStatus: 'inactive' }));
  t.mock.method(Student, 'countDocuments', async () => 3);
  const ok = await request('GET', '/advisors/lookup?email=MONA@guc.edu.eg');
  assert.equal(ok.status, 200);
  assert.deepEqual(ok.body, { fullName: 'Dr. Mona', email: 'mona@guc.edu.eg', alreadyMember: false, accountStatus: 'inactive', assignedStudentCount: 3 });
  assert.equal((await request('GET', '/advisors/lookup?email=mona@student.guc.edu.eg')).status, 400);
  assert.equal((await request('GET', '/advisors/lookup?email=')).status, 400);
});

test('R11/R12: only coordinators add or remove advisors', async (t) => {
  const request = await requestFor(t, 'administrator');
  assert.equal((await request('GET', '/advisors/lookup?email=mona@guc.edu.eg')).status, 403);
  assert.equal((await request('POST', '/advisors', { email: 'mona@guc.edu.eg' })).status, 403);
  assert.equal((await request('DELETE', '/advisors/mona@guc.edu.eg')).status, 403);
});

test('R11 + R13: adding an advisor flips membership atomically, logs it and emails them', async (t) => {
  const request = await requestFor(t, 'coordinator');
  t.mock.method(User, 'findOne', async () => advisorDoc());
  let update;
  const updated = advisorDoc({ advising: { isMember: true, history: [{ action: 'added' }] } });
  t.mock.method(Staff, 'findOneAndUpdate', async (filter, change) => { update = { filter, change }; return updated; });
  const emails = [];
  console.log.mock.mockImplementation((text) => emails.push(text));

  const res = await request('POST', '/advisors', { email: 'mona@guc.edu.eg' });
  assert.equal(res.status, 201);
  assert.equal(res.body.emailSent, true);
  assert.deepEqual(update.filter['advising.isMember'], { $ne: true });
  assert.equal(update.change.$set['advising.isMember'], true);
  assert.equal(update.change.$push['advising.history'].action, 'added');
  assert.equal(String(update.change.$push['advising.history'].by), meId);
  assert.ok(updated.advising.history[0].emailNotifiedAt instanceof Date);
  assert.ok(emails.some((e) => /mona@guc\.edu\.eg/.test(e) && /added to the USMS advising system/.test(e)));
});

test('R11: adding is refused for members, deactivated accounts and a lost race', async (t) => {
  const request = await requestFor(t, 'coordinator');
  const findOne = t.mock.method(User, 'findOne', async () => advisorDoc({ advising: { isMember: true, history: [] } }));
  assert.equal((await request('POST', '/advisors', { email: 'mona@guc.edu.eg' })).status, 409);

  findOne.mock.mockImplementation(async () => advisorDoc({ accountStatus: 'inactive' }));
  assert.equal((await request('POST', '/advisors', { email: 'mona@guc.edu.eg' })).status, 400);

  findOne.mock.mockImplementation(async () => null);
  assert.equal((await request('POST', '/advisors', { email: 'ghost@guc.edu.eg' })).status, 404);

  findOne.mock.mockImplementation(async () => advisorDoc());
  t.mock.method(Staff, 'findOneAndUpdate', async () => null); // someone else added them first
  assert.equal((await request('POST', '/advisors', { email: 'mona@guc.edu.eg' })).status, 409);
});

test('R12 + R13: removing flips membership, unassigns their students (history kept) and emails them', async (t) => {
  const request = await requestFor(t, 'coordinator');
  t.mock.method(User, 'findOne', async () => advisorDoc({ accountStatus: 'inactive', advising: { isMember: true, history: [] } }));
  const session = mockTransaction(t);
  let update;
  t.mock.method(Staff, 'findOneAndUpdate', async (filter, change, options) => {
    update = { filter, change, options };
    return advisorDoc({ advising: { isMember: false, history: [{ action: 'added' }, { action: 'removed' }] } });
  });
  let unassign;
  t.mock.method(Student, 'updateMany', async (filter, change, options) => { unassign = { filter, change, options }; return { modifiedCount: 2 }; });

  const res = await request('DELETE', `/advisors/${encodeURIComponent('mona@guc.edu.eg')}`);
  assert.equal(res.status, 200);
  assert.equal(res.body.emailSent, true);
  assert.equal(res.body.unassignedStudents, 2);
  assert.match(res.body.message, /2 students are now unassigned/);
  assert.equal(update.filter['advising.isMember'], true);
  assert.equal(update.change.$set['advising.isMember'], false);
  assert.equal(update.change.$push['advising.history'].action, 'removed');
  assert.equal(update.options.session, session);
  // Students: only the advisor link is cleared and the open history entry closed; nothing is removed.
  assert.equal(String(unassign.filter.assignedAdvisor), advisorId);
  assert.equal(unassign.change.$set.assignedAdvisor, null);
  assert.ok(unassign.change.$set['advisorHistory.$[open].unassignedAt'] instanceof Date);
  assert.equal(String(unassign.change.$set['advisorHistory.$[open].unassignedBy']), meId);
  assert.deepEqual(Object.keys(unassign.change), ['$set']);
  assert.equal(String(unassign.options.arrayFilters[0]['open.advisor']), advisorId);
  assert.equal(unassign.options.arrayFilters[0]['open.unassignedAt'], null);
  assert.equal(unassign.options.session, session);
  assert.ok(session.ended);
});

test('R12: if the removal loses a race nothing is unassigned', async (t) => {
  const request = await requestFor(t, 'coordinator');
  t.mock.method(User, 'findOne', async () => advisorDoc({ advising: { isMember: true, history: [] } }));
  const session = mockTransaction(t);
  t.mock.method(Staff, 'findOneAndUpdate', async () => null);
  const updateMany = t.mock.method(Student, 'updateMany', async () => ({ modifiedCount: 0 }));
  assert.equal((await request('DELETE', '/advisors/mona@guc.edu.eg')).status, 409);
  assert.equal(updateMany.mock.callCount(), 0);
  assert.ok(session.ended);
});

test('R12: removing an advisor with no students says nothing about unassigning', async (t) => {
  const request = await requestFor(t, 'coordinator');
  t.mock.method(User, 'findOne', async () => advisorDoc({ advising: { isMember: true, history: [] } }));
  mockTransaction(t);
  t.mock.method(Staff, 'findOneAndUpdate', async () => advisorDoc({ advising: { isMember: false, history: [{ action: 'removed' }] } }));
  t.mock.method(Student, 'updateMany', async () => ({ modifiedCount: 0 }));
  const res = await request('DELETE', '/advisors/mona@guc.edu.eg');
  assert.equal(res.status, 200);
  assert.equal(res.body.unassignedStudents, 0);
  assert.equal(res.body.message, 'Dr. Mona was removed from the advising system');
});

test('R12: the advisor list reports how many students each advisor has', async (t) => {
  const request = await requestFor(t, 'coordinator');
  t.mock.method(User, 'find', () => query([advisorDoc({ advising: { isMember: true } })]));
  t.mock.method(Student, 'aggregate', async () => [{ _id: advisorId, count: 4 }]);
  const res = await request('GET', '/advisors');
  assert.equal(res.status, 200);
  assert.equal(res.body.advisors[0].assignedStudentCount, 4);
});

test('R12: removing a non-member is refused', async (t) => {
  const request = await requestFor(t, 'coordinator');
  t.mock.method(User, 'findOne', async () => advisorDoc());
  assert.equal((await request('DELETE', '/advisors/mona@guc.edu.eg')).status, 409);
});

/* ---------------- Req 14 ---------------- */

function studentDoc(overrides = {}) {
  return {
    _id: studentDocId,
    fullName: 'Omar',
    studentType: 'advising',
    assignedAdvisor: otherId,
    advisorHistory: [{ advisor: otherId, assignedAt: new Date('2026-01-01') }],
    schedule: 'untouched',
    async save() { return this; },
    async populate() { this.assignedAdvisor = { _id: this.assignedAdvisor, fullName: 'Dr. Mona', email: 'mona@guc.edu.eg' }; return this; },
    ...overrides,
  };
}

test('R14: only coordinators assign advisors', async (t) => {
  const request = await requestFor(t, 'advisor');
  assert.equal((await request('PUT', `/students/${studentDocId}/advisor`, { advisorEmail: 'mona@guc.edu.eg' })).status, 403);
});

test('R14: reassignment closes the previous history entry and keeps everything else', async (t) => {
  const request = await requestFor(t, 'coordinator');
  const session = {};
  t.mock.method(mongoose.connection, 'transaction', async (work) => work(session));
  const student = studentDoc({ accountStatus: 'active', async save(options) {
    assert.equal(options.session, session);
    this.advisorHistory.at(-1).assignedAt = new Date(); // Mongoose supplies this schema default.
    return this;
  } });
  t.mock.method(Student, 'findById', () => ({ ...query(student), session() { return this; },
    then(resolve, reject) { return Promise.resolve(student).then(resolve, reject); } }));
  t.mock.method(User, 'findOne', async () => advisorDoc({ advising: { isMember: true, history: [] } }));
  t.mock.method(Staff, 'find', () => ({ ...query([{ _id: advisorId }]), session() { return this; } }));
  const notification = t.mock.method(Notification, 'updateOne', async (filter, update, options) => {
    assert.equal(options.session, session);
    assert.equal(update.$setOnInsert.recipient, advisorId);
    assert.equal(update.$setOnInsert.type, 'advisor_assigned_student');
  });

  const res = await request('PUT', `/students/${studentDocId}/advisor`, { advisorEmail: 'mona@guc.edu.eg' });
  assert.equal(res.status, 200);
  assert.equal(student.advisorHistory.length, 2);
  assert.ok(student.advisorHistory[0].unassignedAt instanceof Date);
  assert.equal(String(student.advisorHistory[0].unassignedBy), meId);
  assert.equal(String(student.advisorHistory[1].advisor), advisorId);
  assert.equal(student.schedule, 'untouched');
  assert.equal(res.body.assignedAdvisor.email, 'mona@guc.edu.eg');
  assert.equal(notification.mock.callCount(), 1);
});

test('R14: refuses normal students, removed or deactivated advisors and the same advisor', async (t) => {
  const request = await requestFor(t, 'coordinator');
  const findById = t.mock.method(Student, 'findById', async () => studentDoc({ studentType: 'normal' }));
  const findOne = t.mock.method(User, 'findOne', async () => advisorDoc({ advising: { isMember: true, history: [] } }));
  const put = () => request('PUT', `/students/${studentDocId}/advisor`, { advisorEmail: 'mona@guc.edu.eg' });

  assert.equal((await put()).status, 400);

  findById.mock.mockImplementation(async () => studentDoc());
  findOne.mock.mockImplementation(async () => advisorDoc()); // not a member
  assert.equal((await put()).status, 400);

  findOne.mock.mockImplementation(async () => advisorDoc({ accountStatus: 'inactive', advising: { isMember: true, history: [] } }));
  assert.equal((await put()).status, 400);

  findById.mock.mockImplementation(async () => studentDoc({ assignedAdvisor: advisorId }));
  findOne.mock.mockImplementation(async () => advisorDoc({ advising: { isMember: true, history: [] } }));
  assert.equal((await put()).status, 409);

  assert.equal((await request('PUT', '/students/not-an-id/advisor', { advisorEmail: 'mona@guc.edu.eg' })).status, 400);
  assert.equal((await request('PUT', `/students/${studentDocId}/advisor`, {})).status, 400);
});

/* ---------------- Req 15 ---------------- */

test('R15: an advising student sees only their advisor’s name and GUC email', async (t) => {
  const request = await requestFor(t, 'student', {
    studentType: 'advising',
    assignedAdvisor: advisorId,
    async populate() { this.assignedAdvisor = { _id: advisorId, fullName: 'Dr. Mona', email: 'mona@guc.edu.eg', passwordHash: 'x' }; },
  });
  const res = await request('GET', '/students/me/advisor');
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { advisor: { fullName: 'Dr. Mona', email: 'mona@guc.edu.eg' } });
});

test('R15: an unassigned advising student gets advisor: null', async (t) => {
  const request = await requestFor(t, 'student', { studentType: 'advising', assignedAdvisor: null, async populate() {} });
  const res = await request('GET', '/students/me/advisor');
  assert.equal(res.status, 200);
  assert.equal(res.body.advisor, null);
});

test('R15: normal students are refused', async (t) => {
  const request = await requestFor(t, 'student', { studentType: 'normal' });
  assert.equal((await request('GET', '/students/me/advisor')).status, 403);
});

test('R15: staff cannot use the student endpoint', async (t) => {
  const request = await requestFor(t, 'coordinator');
  assert.equal((await request('GET', '/students/me/advisor')).status, 403);
});
