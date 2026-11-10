import test from 'node:test';
import assert from 'node:assert/strict';
import { Student } from '../models/index.js';
import { buildFinancialRecordFilter } from './financialRecordService.js';

test('financial search matches literal student IDs and both reference types', async (t) => {
  const studentId = '000000000000000000000001';
  t.mock.method(Student, 'distinct', async (field, query) => {
    assert.equal(field, '_id');
    assert.equal(query.studentId.source, '58\\.1\\+');
    return [studentId];
  });
  const filter = await buildFinancialRecordFilter({ search: ' 58.1+ ' });
  assert.equal(filter.$or[0]['studentSnapshot.studentId'].source, '58\\.1\\+');
  assert.deepEqual(filter.$or[1].student.$in, [studentId]);
  assert.equal(filter.$or[2].reference.test('DEF-58.1+'), true);
  assert.equal(filter.$or[2].reference.test('TXN-58X111'), false);
  assert.equal(filter.$or[3]['payment.gatewayTransactionId'].flags, 'i');
  assert.equal(filter.$or.length, 4); // Non-ObjectId searches never cause a cast error.
});

test('request ID search combines with settlement, status, and inclusive Cairo dates', async (t) => {
  t.mock.method(Student, 'distinct', async () => []);
  const id = '000000000000000000000002';
  const filter = await buildFinancialRecordFilter({
    search: id, settlementOption: 'pay_now', status: 'refunded',
    dateFrom: '2026-04-24', dateTo: '2026-04-24',
  });
  assert.equal(String(filter.$or[4].extraHoursRequest), id);
  assert.equal(filter.kind, 'payment');
  assert.equal(filter.status, 'refunded');
  const comparisons = filter.$expr.$and;
  assert.equal(comparisons[0].$gte[1], '2026-04-24');
  assert.equal(comparisons[1].$lte[1], '2026-04-24');
  const date = comparisons[0].$gte[0].$dateToString;
  assert.equal(date.timezone, 'Africa/Cairo');
  assert.equal(date.format, '%Y-%m-%d');
  assert.deepEqual(date.date, { $ifNull: ['$payment.paidAt', { $ifNull: ['$deferral.confirmedAt', '$createdAt'] }] });
});

test('filters support open-ended ranges and an unfiltered list', async () => {
  assert.deepEqual(await buildFinancialRecordFilter(), {});
  const from = await buildFinancialRecordFilter({ dateFrom: '2024-02-29' });
  assert.equal(from.$expr.$and.length, 1);
  assert.ok(from.$expr.$and[0].$gte);
  const to = await buildFinancialRecordFilter({ dateTo: '2026-11-10', settlementOption: 'defer_to_installment', status: 'outstanding' });
  assert.ok(to.$expr.$and[0].$lte);
  assert.equal(to.kind, 'deferred_charge');
});

test('invalid dates, enum values and non-string query values return 400', async () => {
  for (const query of [
    { dateFrom: '2026-02-29' }, { dateTo: '2026-13-01' }, { dateFrom: 'tomorrow' },
    { dateFrom: '2026-11-10', dateTo: '2026-11-09' },
    { settlementOption: 'wallet' }, { status: 'paid' }, { search: { $ne: '' } },
    { status: ['failed', 'succeeded'] }, { search: 'x'.repeat(201) },
  ]) {
    await assert.rejects(buildFinancialRecordFilter(query), { status: 400 });
  }
});
