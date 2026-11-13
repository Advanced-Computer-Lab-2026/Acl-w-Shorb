// R99, R100: financial-record search and filters. No database: model statics are mocked.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FinancialRecord, Student } from '../models/index.js';
import { buildFinancialRecordFilter, cairoDayStart, getFinancialRecords } from './financialRecordService.js';

const noStudent = (t) => t.mock.method(Student, 'findOne', () => ({ select: () => ({ lean: async () => null }) }));
const branch = (filter, key) => filter.$and.flatMap((part) => part.$or).find((cond) => key in cond);

test('R99: search is an exact match on student ID and both reference types', async (t) => {
  const studentId = '000000000000000000000001';
  t.mock.method(Student, 'findOne', (query) => {
    assert.deepEqual(query, { studentId: '58-1106' }, 'exact, indexed lookup instead of a regex scan');
    return { select: () => ({ lean: async () => ({ _id: studentId }) }) };
  });
  const filter = await buildFinancialRecordFilter({ search: ' 58-1106 ' });
  assert.equal(branch(filter, 'studentSnapshot.studentId')['studentSnapshot.studentId'], '58-1106');
  assert.equal(branch(filter, 'student').student, studentId);
  assert.deepEqual(branch(filter, 'reference').reference, { $in: ['58-1106'] });
  assert.equal(filter.$and[0].$or.length, 4); // Non-ObjectId searches never cause a cast error.
});

test('R99: a partial ID or year does not match other records; lower-case references are found', async (t) => {
  noStudent(t);
  const partial = await buildFinancialRecordFilter({ search: '58-1' });
  assert.equal(branch(partial, 'studentSnapshot.studentId')['studentSnapshot.studentId'], '58-1');
  assert.ok(!JSON.stringify(partial).includes('$regex'), 'no substring matching');

  const lower = await buildFinancialRecordFilter({ search: 'def-2025-000301' });
  assert.deepEqual(branch(lower, 'reference').reference.$in, ['def-2025-000301', 'DEF-2025-000301']);
  assert.deepEqual(branch(lower, 'payment.gatewayTransactionId')['payment.gatewayTransactionId'].$in, ['def-2025-000301', 'DEF-2025-000301']);
});

test('R100: request ID search combines with settlement, status, and inclusive Cairo dates', async (t) => {
  noStudent(t);
  const id = '000000000000000000000002';
  const filter = await buildFinancialRecordFilter({
    search: id, settlementOption: 'pay_now', status: 'refunded',
    dateFrom: '2026-04-24', dateTo: '2026-04-24',
  });
  assert.equal(String(branch(filter, 'extraHoursRequest').extraHoursRequest), id);
  assert.equal(filter.kind, 'payment');
  assert.equal(filter.status, 'refunded');
  // Summer time starts in Cairo at midnight on 24 Apr 2026, so that day runs from 23 Apr 22:00Z
  // (UTC+2) up to 24 Apr 21:00Z (UTC+3): a 23-hour day.
  const [paid, confirmed, created] = filter.$and[0].$or;
  const range = { $gte: new Date('2026-04-23T22:00:00Z'), $lt: new Date('2026-04-24T21:00:00Z') };
  assert.deepEqual(paid, { 'payment.paidAt': range });
  assert.deepEqual(confirmed, { 'payment.paidAt': null, 'deferral.confirmedAt': range });
  assert.deepEqual(created, { 'payment.paidAt': null, 'deferral.confirmedAt': null, createdAt: range });
  assert.ok(!filter.$expr, 'no per-document $expr');
});

test('R100: Cairo day bounds follow winter and summer time', () => {
  assert.equal(cairoDayStart('2026-01-15').toISOString(), '2026-01-14T22:00:00.000Z');
  assert.equal(cairoDayStart('2026-07-15').toISOString(), '2026-07-14T21:00:00.000Z');
});

test('R100: filters support open-ended ranges and an unfiltered list', async () => {
  assert.deepEqual(await buildFinancialRecordFilter(), {});
  const from = await buildFinancialRecordFilter({ dateFrom: '2024-02-29' });
  assert.deepEqual(Object.keys(from.$and[0].$or[0]['payment.paidAt']), ['$gte']);
  const to = await buildFinancialRecordFilter({ dateTo: '2026-11-10', settlementOption: 'defer_to_installment', status: 'outstanding' });
  assert.deepEqual(Object.keys(to.$and[0].$or[0]['payment.paidAt']), ['$lt']);
  assert.equal(to.kind, 'deferred_charge');
});

test('invalid dates, enum values, pages and non-string query values return 400', async () => {
  for (const query of [
    { dateFrom: '2026-02-29' }, { dateTo: '2026-13-01' }, { dateFrom: 'tomorrow' },
    { dateFrom: '2026-11-10', dateTo: '2026-11-09' },
    { settlementOption: 'wallet' }, { status: 'paid' }, { search: { $ne: '' } },
    { status: ['failed', 'succeeded'] }, { search: 'x'.repeat(201) },
    { page: '0' }, { page: '-1' }, { page: '1.5' }, { pageSize: '201' }, { pageSize: 'all' },
  ]) {
    await assert.rejects(getFinancialRecords(query), { status: 400 }, JSON.stringify(query));
  }
});

test('R98: the list is paginated with a total', async (t) => {
  const calls = {};
  t.mock.method(FinancialRecord, 'find', () => {
    const q = {
      select: () => q, populate: () => q, sort: () => q,
      skip: (n) => { calls.skip = n; return q; },
      limit: (n) => { calls.limit = n; return q; },
      lean: async () => [],
    };
    return q;
  });
  t.mock.method(FinancialRecord, 'countDocuments', async () => 120);
  assert.deepEqual(await getFinancialRecords(), { total: 120, page: 1, pageSize: 50, financialRecords: [] });
  assert.deepEqual(calls, { skip: 0, limit: 50 });
  await getFinancialRecords({ page: '3', pageSize: '20' });
  assert.deepEqual(calls, { skip: 40, limit: 20 });
});
