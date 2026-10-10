// Run from frontend/: node --test src/utils/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ENTIRE_TRANSCRIPT, attendedYears, transcriptFor } from './transcriptYears.js';

const completed = [
  { code: 'CSEN 102', academicYear: '2023/2024', season: 'winter', attemptType: 'regular' },
  { code: 'MATH 103', academicYear: '2023/2024', season: 'winter', attemptType: 'first_makeup' },
  { code: 'CSEN 202', academicYear: '2024/2025', season: 'spring', attemptType: 'regular' },
  { code: 'DE 101', academicYear: '2025/2026', season: 'summer', attemptType: 'regular' },
  { code: 'OLD', academicYear: undefined },
];

test('attended years are unique and newest first', () => {
  assert.deepEqual(attendedYears(completed), ['2025/2026', '2024/2025', '2023/2024']);
  assert.deepEqual(attendedYears([]), []);
});

test('one year keeps its terms and makeups; the entire transcript keeps everything', () => {
  assert.deepEqual(transcriptFor(completed, '2023/2024').map((c) => c.code), ['CSEN 102', 'MATH 103']);
  assert.equal(transcriptFor(completed, ENTIRE_TRANSCRIPT).length, completed.length);
  assert.equal(transcriptFor(completed, undefined).length, completed.length);
  assert.deepEqual(transcriptFor(completed, '1999/2000'), []);
});
