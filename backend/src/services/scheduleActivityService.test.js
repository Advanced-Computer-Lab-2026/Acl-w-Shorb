import test from 'node:test';
import assert from 'node:assert/strict';
import { historyFilter, activityCsvRow, cairoMidnight } from './scheduleActivityService.js';

test('history filters combine action, literal staff/student search and inclusive Cairo dates', () => {
  const filter = historyFilter({ action: 'reopened', search: 'a.b(', from: '2026-11-01', to: '2026-11-01' });
  assert.equal(filter.action, 'reopened');
  assert.equal(filter.$or[0].studentId.source, 'a\\.b\\(');
  assert.equal(filter.at.$gte.toISOString(), '2026-10-31T22:00:00.000Z');
  assert.equal(filter.at.$lt.toISOString(), '2026-11-01T22:00:00.000Z');
  assert.equal(cairoMidnight('2026-07-01').toISOString(), '2026-06-30T21:00:00.000Z');
  assert.equal(cairoMidnight('2026-04-24').toISOString(), '2026-04-23T22:00:00.000Z');
});
test('invalid actions, impossible dates and reversed ranges fail closed', () => {
  for (const query of [{ action: 'deleted' }, { from: '2026-02-30' }, { from: '2026-12-01', to: '2026-01-01' }, { student: 'bad' }]) {
    assert.throws(() => historyFilter(query), { status: 400 });
  }
});
test('CSV preserves quotes and line breaks while preventing spreadsheet formulas', () => {
  const row = activityCsvRow({ studentId: '64-12345', studentName: '=IMPORT("x")', action: 'reopened', at: new Date(0), reason: 'Correction, "approved"\nnext line', actor: {} });
  assert.match(row, /"'=IMPORT\(""x""\)"/);
  assert.match(row, /"Correction, ""approved""\nnext line"/);
});
