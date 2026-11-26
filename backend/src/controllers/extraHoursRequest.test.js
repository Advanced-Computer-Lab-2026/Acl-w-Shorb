// Req 88. HTTP + auth + controller tests with DB queries mocked; no database is read or written.
// Run from backend/: node --test src/controllers/extraHoursRequest.test.js
import { after, afterEach, before, beforeEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import app from '../app.js';
import * as E from '../constants/index.js';
import { AcademicTerm, ExtraHoursRequest, FinancialRecord, User } from '../models/index.js';

const objectId = () => new mongoose.Types.ObjectId();
const student = {
  _id: objectId(), role: E.ROLES.STUDENT, kind: E.USER_KINDS.STUDENT,
  studentType: E.STUDENT_TYPES.ADVISING, tokenVersion: 0, isActive: true,
};
const ownRequest = {
  _id: objectId(), student: student._id,
  term: { _id: objectId(), name: 'Winter 2026/2027', termEnd: new Date(Date.now() + 30 * 86400000) },
  decision: { status: E.DECISION_STATUS.APPROVED, decidedAt: '2026-11-10T09:00:00.000Z' },
  requestedHours: 5, totalCost: 4600, currency: 'EGP',
  courses: [
    { _id: objectId(), courseCode: 'CSEN 901', courseName: 'Advanced Computer Lab', creditHours: 2, pricePerHour: 800, subtotal: 1600 },
    { _id: objectId(), courseCode: 'MATH 501', courseName: 'Numerical Analysis', creditHours: 3, pricePerHour: 1000, subtotal: 3000 },
  ],
  eligibility: { checks: [{ rule: 'internal-only' }] },
  settlement: { status: E.SETTLEMENT_STATUS.AWAITING_PAYMENT_CHOICE, option: null, activeRecord: null }, history: [{ note: 'Internal history' }],
};

let server;
let base;
let loggedInUser;
const previousSecret = process.env.JWT_SECRET;

before(async () => {
  process.env.JWT_SECRET = 'req88-test-only-secret';
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}/api/extra-hours-requests`;
});

beforeEach(() => {
  loggedInUser = { ...student };
  mock.method(User, 'findById', () => ({ select: async () => loggedInUser }));
});

afterEach(() => mock.restoreAll());
after(async () => {
  await new Promise((resolve) => server.close(resolve));
  if (previousSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = previousSecret;
});

async function get(path, { authenticated = true } = {}) {
  const token = jwt.sign({ id: String(student._id), tokenVersion: 0 }, process.env.JWT_SECRET);
  const response = await fetch(`${base}${path}`, { headers: authenticated ? { cookie: `token=${token}` } : {} });
  return { status: response.status, body: await response.json(), cache: response.headers.get('cache-control') };
}

async function post(path, body, { authenticated = true } = {}) {
  const token = jwt.sign({ id: String(student._id), tokenVersion: 0 }, process.env.JWT_SECRET);
  const response = await fetch(`${base}${path}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(authenticated ? { cookie: `token=${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
}

function queryResult(result, { list = false } = {}) {
  return {
    select(fields) {
      assert.ok(!/eligibility|history|studentSnapshot|requestedBy/.test(fields));
      return this;
    },
    populate(path, fields) {
      assert.equal(path, 'term');
      assert.ok(['name termEnd', 'name termEnd installment'].includes(fields), fields);
      return this;
    },
    sort(order) {
      assert.ok(list);
      assert.deepEqual(order, { 'decision.decidedAt': -1, _id: -1 });
      return this;
    },
    lean: async () => result,
  };
}

function assertOwnerFilter(filter) {
  assert.equal(String(filter.student), String(student._id));
  assert.equal(filter['decision.status'], E.DECISION_STATUS.APPROVED);
}

test('both endpoints require a login', async () => {
  for (const path of ['/mine', `/mine/${ownRequest._id}`]) {
    const result = await get(path, { authenticated: false });
    assert.equal(result.status, 401);
    assert.deepEqual(Object.keys(result.body), ['message']);
  }
});

test('both endpoints reject normal students and staff', async () => {
  for (const user of [
    { ...student, studentType: E.STUDENT_TYPES.NORMAL },
    ...[E.ROLES.ADVISOR, E.ROLES.COORDINATOR, E.ROLES.ADMINISTRATOR].map((role) => ({ ...student, role })),
  ]) {
    loggedInUser = user;
    for (const path of ['/mine', `/mine/${ownRequest._id}`]) {
      const result = await get(path);
      assert.equal(result.status, 403);
      assert.deepEqual(Object.keys(result.body), ['message']);
    }
  }
});

test('inactive accounts and revoked sessions cannot read requests', async () => {
  for (const user of [{ ...student, isActive: false }, { ...student, tokenVersion: 1 }]) {
    loggedInUser = user;
    assert.equal((await get('/mine')).status, 401);
    assert.equal((await get(`/mine/${ownRequest._id}`)).status, 401);
  }
});

test('listing is scoped to the owner and approval, ignoring client attempts to override either', async () => {
  mock.method(ExtraHoursRequest, 'find', (filter) => {
    assertOwnerFilter(filter);
    assert.deepEqual(Object.keys(filter).sort(), ['decision.status', 'student']);
    return queryResult([ownRequest], { list: true });
  });
  const result = await get(`/mine?student=${objectId()}&status=${E.DECISION_STATUS.PENDING}&term=${objectId()}`);
  assert.equal(result.status, 200);
  assert.equal(result.cache, 'private, no-store');
  assert.deepEqual(result.body, [{
    id: String(ownRequest._id),
    term: { id: String(ownRequest.term._id), name: ownRequest.term.name },
    approvedAt: ownRequest.decision.decidedAt,
    requestedHours: 5, totalCost: 4600, currency: 'EGP',
    // R90: the list shows which approved requests still need a settlement choice.
    settlement: { option: null, status: E.SETTLEMENT_STATUS.AWAITING_PAYMENT_CHOICE, chosenAt: null, actionable: true, blockedReason: null },
  }]);
});

test('no approved requests returns an empty array', async () => {
  mock.method(ExtraHoursRequest, 'find', (filter) => {
    assertOwnerFilter(filter);
    return queryResult([], { list: true });
  });
  assert.deepEqual((await get('/mine')).body, []);
});

test('detail returns exact saved line items, both pricing rates and totals, without internal data', async () => {
  mock.method(ExtraHoursRequest, 'findOne', (filter) => {
    assertOwnerFilter(filter);
    assert.equal(filter._id, String(ownRequest._id));
    return queryResult(ownRequest);
  });
  const result = await get(`/mine/${ownRequest._id}`);
  assert.equal(result.status, 200);
  assert.equal(result.cache, 'private, no-store');
  assert.deepEqual(result.body.courses, ownRequest.courses.map(({ _id, ...course }) => ({ ...course, id: String(_id) })));
  assert.equal(result.body.totalCost, 4600);
  assert.equal(result.body.requestedHours, 5);
  assert.deepEqual(Object.keys(result.body).sort(), ['approvedAt', 'courses', 'currency', 'id', 'installment', 'requestedHours', 'settlement', 'term', 'totalCost']);
});

test('detail includes the current settlement choice without exposing internal payment records', async () => {
  mock.method(ExtraHoursRequest, 'findOne', () => queryResult(ownRequest));
  const result = await get(`/mine/${ownRequest._id}`);
  assert.deepEqual(result.body.settlement, {
    option: null,
    status: E.SETTLEMENT_STATUS.AWAITING_PAYMENT_CHOICE,
    chosenAt: null,
    actionable: true,
    blockedReason: null,
  });
  assert.equal(Object.prototype.hasOwnProperty.call(result.body, 'activeRecord'), false);
});

test('the settlement says when it can no longer be acted on: ended term, cancelled request, settled', async () => {
  const cases = [
    [{ term: { ...ownRequest.term, name: 'Winter 2025/2026', termEnd: new Date('2026-01-31') } }, false, /Winter 2025\/2026 has ended/],
    [{ settlement: { status: E.SETTLEMENT_STATUS.CANCELLED }, revokedAt: new Date() }, false, /was cancelled/],
    [{ settlement: { status: E.SETTLEMENT_STATUS.FAILED, option: E.SETTLEMENT_OPTIONS.PAY_NOW } }, true, null],
    [{ settlement: { status: E.SETTLEMENT_STATUS.PAID } }, false, null],
  ];
  for (const [change, actionable, reason] of cases) {
    const find = mock.method(ExtraHoursRequest, 'findOne', () => queryResult({ ...ownRequest, ...change }));
    const { body } = await get(`/mine/${ownRequest._id}`);
    assert.equal(body.settlement.actionable, actionable, JSON.stringify(change));
    if (reason) assert.match(body.settlement.blockedReason, reason); else assert.equal(body.settlement.blockedReason, null);
    find.mock.restore();
  }
});

test('advising students can save a settlement choice while the request awaits payment choice', async () => {
  mock.method(ExtraHoursRequest, 'findOne', (filter) => {
    assertOwnerFilter(filter);
    assert.equal(filter._id, String(ownRequest._id));
    return { ...ownRequest, settlement: { status: E.SETTLEMENT_STATUS.AWAITING_PAYMENT_CHOICE, option: null } };
  });
  const openTerm = { ...ownRequest.term, installment: { label: 'Past-due installment', dueDate: new Date(Date.now() - 86400000) } };
  mock.method(AcademicTerm, 'findById', () => ({ select() { return this; }, session() { return this; }, lean: async () => openTerm }));
  const update = mock.method(ExtraHoursRequest, 'findOneAndUpdate', async (filter, change) => {
    assertOwnerFilter(filter);
    // The write is conditional: a request settled meanwhile is never overwritten.
    assert.deepEqual(filter['settlement.status'].$in, [
      E.SETTLEMENT_STATUS.AWAITING_PAYMENT_CHOICE, E.SETTLEMENT_STATUS.FAILED, E.SETTLEMENT_STATUS.CANCELLED,
    ]);
    assert.equal(filter.revokedAt, null);
    assert.equal(filter['cancellation.cancelledAt'], null);
    return {
      _id: ownRequest._id,
      settlement: {
        status: E.SETTLEMENT_STATUS.AWAITING_PAYMENT_CHOICE,
        option: change.$set['settlement.option'],
        chosenAt: change.$set['settlement.chosenAt'],
      },
    };
  });
  const result = await post(`/${ownRequest._id}/settlement-choice`, { option: E.SETTLEMENT_OPTIONS.DEFER });
  assert.equal(result.status, 200);
  assert.equal(update.mock.callCount(), 1);
  assert.equal(result.body.id, String(ownRequest._id));
  assert.equal(result.body.settlement.option, E.SETTLEMENT_OPTIONS.DEFER);
  assert.equal(result.body.settlement.status, E.SETTLEMENT_STATUS.AWAITING_PAYMENT_CHOICE);
  assert.ok(result.body.settlement.chosenAt);
});

test('unconfigured installments are unavailable without blocking pay now', async () => {
  mock.method(ExtraHoursRequest, 'findOne', () => ({ ...queryResult(ownRequest), ...ownRequest }));
  mock.method(AcademicTerm, 'findById', () => ({ select() { return this; }, session() { return this; }, lean: async () => ownRequest.term }));
  const update = mock.method(ExtraHoursRequest, 'findOneAndUpdate', async () => ownRequest);
  assert.equal((await get(`/mine/${ownRequest._id}`)).body.installment, null);
  const result = await post(`/${ownRequest._id}/settlement-choice`, { option: E.SETTLEMENT_OPTIONS.DEFER });
  assert.equal(result.status, 409);
  assert.match(result.body.message, /No university installment/);
  assert.equal(update.mock.callCount(), 0);
  assert.equal((await post(`/${ownRequest._id}/settlement-choice`, { option: E.SETTLEMENT_OPTIONS.PAY_NOW })).status, 200);
});

test('a settled request cannot change its settlement choice', async () => {
  mock.method(ExtraHoursRequest, 'findOne', () => ({ ...ownRequest, settlement: { status: E.SETTLEMENT_STATUS.PAID } }));
  mock.method(ExtraHoursRequest, 'findOneAndUpdate', () => assert.fail('A settled request must not be updated'));
  const result = await post(`/${ownRequest._id}/settlement-choice`, { option: E.SETTLEMENT_OPTIONS.DEFER });
  assert.equal(result.status, 409);
  assert.deepEqual(result.body, { message: 'This extra-hours request is no longer awaiting a payment choice.' });
});

test('a request whose term has ended cannot be settled', async () => {
  mock.method(ExtraHoursRequest, 'findOne', () => ({ ...ownRequest, settlement: { status: E.SETTLEMENT_STATUS.FAILED } }));
  mock.method(AcademicTerm, 'findById', () => ({
    select() { return this; }, session() { return this; }, lean: async () => ({ name: 'Winter 2025/2026', termEnd: new Date('2026-01-31') }),
  }));
  mock.method(ExtraHoursRequest, 'findOneAndUpdate', () => assert.fail('An ended term must not be updated'));
  const result = await post(`/${ownRequest._id}/settlement-choice`, { option: E.SETTLEMENT_OPTIONS.PAY_NOW });
  assert.equal(result.status, 409);
  assert.deepEqual(result.body, { message: 'Winter 2025/2026 has ended, so this extra-hours request can no longer be settled.' });
});

test('settlement choice validates the option and does not query for invalid input', async () => {
  const findOne = mock.method(ExtraHoursRequest, 'findOne', () => assert.fail('Invalid choices must not reach the query'));
  const result = await post(`/${ownRequest._id}/settlement-choice`, { option: 'wallet' });
  assert.equal(result.status, 400);
  assert.deepEqual(result.body, { message: 'Choose whether to pay now or add the amount to your next installment.' });
  assert.equal(findOne.mock.callCount(), 0);
});

test('deferred confirmation requires the defer option before starting a transaction', async () => {
  const request = {
    ...ownRequest,
    settlement: { status: E.SETTLEMENT_STATUS.AWAITING_PAYMENT_CHOICE, option: E.SETTLEMENT_OPTIONS.PAY_NOW },
  };
  mock.method(ExtraHoursRequest, 'findOne', (filter) => {
    assertOwnerFilter(filter);
    assert.equal(filter._id, String(ownRequest._id));
    return request;
  });
  const result = await post(`/${ownRequest._id}/deferred-confirmation`);
  assert.equal(result.status, 409);
  assert.deepEqual(result.body, { message: 'Choose add to next installment before confirming the deferred charge.' });
});

test('confirmation rechecks the installment inside the transaction', async () => {
  const request = { ...ownRequest, settlement: { ...ownRequest.settlement, option: E.SETTLEMENT_OPTIONS.DEFER } };
  const session = {};
  mock.method(ExtraHoursRequest, 'findOne', () => ({ ...request, session: async () => request }));
  mock.method(mongoose.connection, 'transaction', async (run) => run(session));
  mock.method(AcademicTerm, 'findById', () => ({
    select() { return this; },
    session(value) { this.inTransaction = value === session; return this; },
    async lean() {
      return this.inTransaction ? ownRequest.term : {
        ...ownRequest.term, installment: { label: 'Previously configured', dueDate: new Date() },
      };
    },
  }));
  const result = await post(`/${ownRequest._id}/deferred-confirmation`);
  assert.equal(result.status, 409);
  assert.match(result.body.message, /No university installment/);
});

test('another student, unapproved requests and missing requests all have the same 404', async () => {
  for (const id of [objectId(), objectId(), objectId()]) {
    const find = mock.method(ExtraHoursRequest, 'findOne', (filter) => {
      assertOwnerFilter(filter);
      assert.equal(filter._id, String(id));
      return queryResult(null);
    });
    const result = await get(`/mine/${id}`);
    assert.equal(result.status, 404);
    assert.deepEqual(result.body, { message: 'Approved extra-hours request not found.' });
    find.mock.restore();
  }
});

test('malformed request IDs return a clear 400 before querying', async () => {
  const find = mock.method(ExtraHoursRequest, 'findOne', () => assert.fail('Invalid IDs must not reach the query'));
  for (const id of ['invalid-id', '123456789012', '00000000000000000000000Z']) {
    const result = await get(`/mine/${id}`);
    assert.equal(result.status, 400);
    assert.deepEqual(result.body, { message: 'Invalid extra-hours request ID.' });
  }
  assert.equal(find.mock.callCount(), 0);
});

test('a removed term or missing optional approval date/course name does not hide the cost breakdown', async () => {
  mock.method(ExtraHoursRequest, 'findOne', () => queryResult({
    ...ownRequest, term: null, decision: undefined, courses: [{ ...ownRequest.courses[0], courseName: undefined }],
  }));
  const result = await get(`/mine/${ownRequest._id}`);
  assert.equal(result.status, 200);
  assert.equal(result.body.term, null);
  assert.equal(result.body.approvedAt, null);
  assert.equal(result.body.courses[0].courseName, '');
  assert.equal(result.body.courses[0].subtotal, 1600);
});

function financialRecords(records, requestSettlement) {
  mock.method(ExtraHoursRequest, 'findOne', (filter) => {
    assertOwnerFilter(filter);
    assert.equal(filter._id, String(ownRequest._id));
    return {
      select: () => ({ lean: async () => ({ ...ownRequest, settlement: requestSettlement }) }),
    };
  });
  mock.method(FinancialRecord, 'find', (filter) => {
    assert.equal(String(filter.student), String(student._id));
    assert.equal(String(filter.extraHoursRequest), String(ownRequest._id));
    return {
      select: () => ({ sort: () => ({ lean: async () => records }) }),
    };
  });
}

function financialRecord(kind, status, attempt = 1) {
  return {
    _id: objectId(), extraHoursRequest: ownRequest._id, kind, status,
    reference: `TEST-${attempt}`, amount: ownRequest.totalCost, currency: 'EGP',
    payment: kind === E.FINANCIAL_RECORD_KINDS.PAYMENT ? { method: E.PAYMENT_METHODS.GATEWAY, attempt } : {},
  };
}

test('a successful retry keeps each previous attempt status separate from the current paid request', async () => {
  const statuses = [E.FINANCIAL_RECORD_STATUS.SUCCEEDED, E.FINANCIAL_RECORD_STATUS.CANCELLED, E.FINANCIAL_RECORD_STATUS.FAILED];
  financialRecords(statuses.map((status, index) => financialRecord(E.FINANCIAL_RECORD_KINDS.PAYMENT, status, 3 - index)), {
    option: E.SETTLEMENT_OPTIONS.PAY_NOW, status: E.SETTLEMENT_STATUS.PAID,
  });
  const result = await get(`/${ownRequest._id}/financial-history`);
  assert.equal(result.status, 200);
  assert.deepEqual(result.body.map((record) => record.status), statuses);
  assert.deepEqual(result.body.map((record) => record.attempt), [3, 2, 1]);
  assert.ok(result.body.every((record) => record.option === E.SETTLEMENT_OPTIONS.PAY_NOW));
  assert.ok(result.body.every((record) => record.settlementStatus === E.SETTLEMENT_STATUS.PAID));
});

test('historical payments remain pay-now records even when the request now has a deferral option', async () => {
  financialRecords([
    financialRecord(E.FINANCIAL_RECORD_KINDS.PAYMENT, E.FINANCIAL_RECORD_STATUS.FAILED),
    financialRecord(E.FINANCIAL_RECORD_KINDS.PAYMENT, E.FINANCIAL_RECORD_STATUS.REFUNDED),
  ], { option: E.SETTLEMENT_OPTIONS.DEFER, status: E.SETTLEMENT_STATUS.DEFERRED });
  const result = await get(`/${ownRequest._id}/financial-history`);
  assert.equal(result.status, 200);
  assert.deepEqual(result.body.map((record) => record.option), [E.SETTLEMENT_OPTIONS.PAY_NOW, E.SETTLEMENT_OPTIONS.PAY_NOW]);
  assert.deepEqual(result.body.map((record) => record.status), [E.FINANCIAL_RECORD_STATUS.FAILED, E.FINANCIAL_RECORD_STATUS.REFUNDED]);
});

test('historical deferred charges retain the installment option when the request now has pay now', async () => {
  financialRecords([
    financialRecord(E.FINANCIAL_RECORD_KINDS.DEFERRED_CHARGE, E.FINANCIAL_RECORD_STATUS.VOIDED),
  ], { option: E.SETTLEMENT_OPTIONS.PAY_NOW, status: E.SETTLEMENT_STATUS.AWAITING_PAYMENT_CHOICE });
  const result = await get(`/${ownRequest._id}/financial-history`);
  assert.equal(result.status, 200);
  assert.equal(result.body[0].option, E.SETTLEMENT_OPTIONS.DEFER);
  assert.equal(result.body[0].status, E.FINANCIAL_RECORD_STATUS.VOIDED);
});

for (const { kind, status, option, otherOption } of [
  {
    kind: E.FINANCIAL_RECORD_KINDS.PAYMENT, status: E.FINANCIAL_RECORD_STATUS.SUCCEEDED,
    option: E.SETTLEMENT_OPTIONS.PAY_NOW, otherOption: E.SETTLEMENT_OPTIONS.DEFER,
  },
  {
    kind: E.FINANCIAL_RECORD_KINDS.DEFERRED_CHARGE, status: E.FINANCIAL_RECORD_STATUS.OUTSTANDING,
    option: E.SETTLEMENT_OPTIONS.DEFER, otherOption: E.SETTLEMENT_OPTIONS.PAY_NOW,
  },
]) {
  test(`the ${kind} document uses its own settlement option rather than the request's current choice`, async () => {
    const record = financialRecord(kind, status);
    mock.method(ExtraHoursRequest, 'findOne', () => ({
      select: () => ({ populate: () => ({ lean: async () => ({ ...ownRequest, settlement: { option: otherOption } }) }) }),
    }));
    mock.method(FinancialRecord, 'findOne', (filter) => {
      assert.equal(String(filter.student), String(student._id));
      assert.equal(String(filter.extraHoursRequest), String(ownRequest._id));
      return { lean: async () => record };
    });
    const result = await get(`/${ownRequest._id}/financial-records/${record._id}/document`);
    assert.equal(result.status, 200);
    assert.equal(result.body.settlementOption, option);
  });
}
