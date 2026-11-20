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
    return { select() { return this; }, populate() { return this; }, sort() { return this; }, skip() { return this; }, limit() { return this; }, lean: async () => records };
  });
  t.mock.method(FinancialRecord, 'countDocuments', async () => records.length);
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
    const { financialRecords, total, page, pageSize } = await response.json();
    assert.equal(financialRecords.length, 2);
    assert.deepEqual([total, page, pageSize], [2, 1, 50]);
    assert.equal(financialRecords[0].settlementOption, 'pay_now');
    assert.equal(financialRecords[0].gatewayTransactionId, 'gw-1');
    assert.equal(financialRecords[0].extraHoursRequest.courses[0].courseCode, 'CS1');
    assert.equal(financialRecords[1].settlementOption, 'defer_to_installment');
    assert.equal(financialRecords[1].student.fullName, 'Omar');
    assert.equal(financialRecords[1].status, 'outstanding');
  }
  t.mock.method(Student, 'findOne', () => ({ select: () => ({ lean: async () => null }) }));
  const filtered = await fetch(`${url}?search=DEF-1&settlementOption=defer_to_installment&status=outstanding&dateFrom=2026-02-01&dateTo=2026-02-01`, { headers: { cookie } });
  assert.equal(filtered.status, 200);
  assert.equal(lastFilter.kind, 'deferred_charge');
  assert.equal(lastFilter.status, 'outstanding');
  const [dates, search] = lastFilter.$and;
  assert.deepEqual(search.$or.find((c) => c.reference).reference, { $in: ['DEF-1'] });
  assert.equal(dates.$or.length, 3);
  for (const query of ['status=unknown', 'settlementOption=wallet', 'dateFrom=2026-02-30', 'dateFrom=2026-02-02&dateTo=2026-02-01', 'search=one&search=two', 'page=0', 'pageSize=1000']) {
    assert.equal((await fetch(`${url}?${query}`, { headers: { cookie } })).status, 400, query);
  }
});

test('record details require staff access and load directly by ID', async (t) => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'financial-record-detail-tests-only';
  const user = { _id: '000000000000000000000001', role: 'student', isActive: true, tokenVersion: 0 };
  t.mock.method(User, 'findById', () => ({ select: async () => user }));
  const id = '000000000000000000000123';
  let queried = 0;
  t.mock.method(FinancialRecord, 'findById', (requestedId) => {
    queried += 1;
    return {
      select() { return this; }, populate() { return this; },
      lean: async () => requestedId === id ? {
        _id: id, kind: 'deferred_charge', reference: 'DEF-2026-000001',
        student: null, studentSnapshot: { fullName: 'Omar', studentId: '58-1' },
        extraHoursRequest: { _id: 'request-1', courses: [{ courseCode: 'CSEN 301', creditHours: 3 }], requestedHours: 3 },
        term: { name: 'Winter 2026/2027' }, amount: 2400, currency: 'EGP', status: 'outstanding',
        deferral: { installmentLabel: 'Next installment', confirmedAt: new Date('2026-11-10') },
        history: [{ to: 'outstanding', at: new Date('2026-11-10') }], createdAt: new Date('2026-11-10'),
      } : null,
    };
  });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });
  const url = `http://127.0.0.1:${server.address().port}/api/financial-records`;
  assert.equal((await fetch(`${url}/${id}`)).status, 401);
  let cookie;
  setAuthCookie({ cookie: (name, value) => { cookie = `${name}=${value}`; } }, user);
  assert.equal((await fetch(`${url}/${id}`, { headers: { cookie } })).status, 403);
  assert.equal(queried, 0);

  for (const role of ['coordinator', 'administrator']) {
    user.role = role;
    const response = await fetch(`${url}/${id}`, { headers: { cookie } });
    assert.equal(response.status, 200);
    const { financialRecord } = await response.json();
    assert.equal(financialRecord.id, id);
    assert.equal(financialRecord.student.fullName, 'Omar');
    assert.equal(financialRecord.extraHoursRequest.courses[0].courseCode, 'CSEN 301');
    assert.equal(financialRecord.settlementOption, 'defer_to_installment');
    assert.equal(financialRecord.history[0].to, 'outstanding');
  }
  assert.equal((await fetch(`${url}/bad-id`, { headers: { cookie } })).status, 400);
  assert.equal((await fetch(`${url}/000000000000000000000999`, { headers: { cookie } })).status, 404);
});
