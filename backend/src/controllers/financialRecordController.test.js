import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import app from '../app.js';
import { FinancialRecord, Student, User } from '../models/index.js';
import { setAuthCookie } from '../utils/tokens.js';

test('financial records list is limited to coordinators and administrators', async (t) => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'financial-record-tests-only';
  const user = { _id: '000000000000000000000001', role: 'student', isActive: true, tokenVersion: 0 };
  t.mock.method(User, 'findById', () => ({ select: async () => user }));
  let queried = 0;
  let lastFilter;
  const records = [
    { _id: 'payment', kind: 'payment', reference: 'TXN-1', student: { fullName: 'Sara', studentId: '58-1' }, extraHoursRequest: { _id: 'request', courses: [{ courseCode: 'CS1' }] }, amount: 2400, currency: 'EGP', status: 'succeeded', payment: { method: 'gateway', gatewayTransactionId: 'gw-1', paidAt: new Date('2026-01-01') }, createdAt: new Date('2026-01-01') },
    { _id: 'deferral', kind: 'deferred_charge', reference: 'DEF-1', student: null, studentSnapshot: { fullName: 'Omar' }, extraHoursRequest: { _id: 'request2' }, amount: 800, currency: 'EGP', status: 'outstanding', deferral: { confirmedAt: new Date('2026-02-01') }, createdAt: new Date('2026-02-01') },
  ];
  t.mock.method(FinancialRecord, 'find', (filter) => {
    lastFilter = filter;
    queried += 1;
    return { select() { return this; }, populate() { return this; }, sort() { return this; }, lean: async () => records };
  });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });
  const url = `http://127.0.0.1:${server.address().port}/api/financial-records`;
  assert.equal((await fetch(url)).status, 401);
  let cookie;
  setAuthCookie({ cookie: (name, value) => { cookie = `${name}=${value}`; } }, user);
  assert.equal((await fetch(url, { headers: { cookie } })).status, 403);
  assert.equal(queried, 0);

  for (const role of ['coordinator', 'administrator']) {
    user.role = role;
    const response = await fetch(url, { headers: { cookie } });
    assert.equal(response.status, 200);
    const { financialRecords } = await response.json();
    assert.equal(financialRecords.length, 2);
    assert.equal(financialRecords[0].settlementOption, 'pay_now');
    assert.equal(financialRecords[0].gatewayTransactionId, 'gw-1');
    assert.equal(financialRecords[0].extraHoursRequest.courses[0].courseCode, 'CS1');
    assert.equal(financialRecords[1].settlementOption, 'defer_to_installment');
    assert.equal(financialRecords[1].student.fullName, 'Omar');
    assert.equal(financialRecords[1].status, 'outstanding');
  }
  t.mock.method(Student, 'distinct', async () => []);
  const filtered = await fetch(`${url}?search=DEF-1&settlementOption=defer_to_installment&status=outstanding&dateFrom=2026-02-01&dateTo=2026-02-01`, { headers: { cookie } });
  assert.equal(filtered.status, 200);
  assert.equal(lastFilter.kind, 'deferred_charge');
  assert.equal(lastFilter.status, 'outstanding');
  assert.equal(lastFilter.$or[2].reference.source, 'DEF-1');
  assert.ok(lastFilter.$expr);
  for (const query of ['status=unknown', 'settlementOption=wallet', 'dateFrom=2026-02-30', 'dateFrom=2026-02-02&dateTo=2026-02-01', 'search=one&search=two']) {
    assert.equal((await fetch(`${url}?${query}`, { headers: { cookie } })).status, 400, query);
  }
});
