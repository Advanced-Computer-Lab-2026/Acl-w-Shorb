import test from 'node:test';
import assert from 'node:assert/strict';
import { recentHistoryDates, scheduleActivityCsv } from './scheduleActivity.js';

test('preset ranges count today in Cairo even when UTC is still yesterday', () => {
  assert.deepEqual(recentHistoryDates(7, new Date('2026-01-07T22:05:00Z')), {
    from: '2026-01-02',
    to: '2026-01-08',
  });
});

test('history CSV preserves the supplied rows and escapes reopening reasons', () => {
  const csv = scheduleActivityCsv([
    { studentId: '58-20', action: 'reopened', scheduleVersion: 2, reopeningReason: 'Move to "Tutorial 4", please.' },
    { studentId: '58-10', action: 'processed', scheduleVersion: 1 },
  ]);
  const [header, reopened, processed] = csv.split('\r\n');
  assert.match(header, /"GUC Email","Role","Date and Time"/);
  assert.match(reopened, /^"58-20","reopened","2".*"Move to ""Tutorial 4"", please\."$/);
  assert.match(processed, /^"58-10","processed","1"/);
});
