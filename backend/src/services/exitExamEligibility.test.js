// Req 108: an exit exam cannot use "not offered" when the course is offered within the next three terms.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EXIT_EXAM_JUSTIFICATIONS } from '../constants/index.js';
import { assertExitExamReasonSupported } from './exitExamService.js';

const terms = [
  { academicYear: '2026/2027', season: 'spring' },
  { academicYear: '2026/2027', season: 'summer' },
  { academicYear: '2027/2028', season: 'winter' },
];
const course = (offeringSeasons) => ({ code: 'CSEN 501', offeringSeasons });

test('Req 108: not-offered is refused when the failed course is offered in a next term', () => {
  assert.throws(
    () => assertExitExamReasonSupported(EXIT_EXAM_JUSTIFICATIONS.NOT_OFFERED, course(['summer']), terms),
    (error) => error.status === 409 && /summer 2026\/2027/.test(error.message),
  );
});

test('Req 108: not-offered is allowed when no next term offers the failed course', () => {
  assert.doesNotThrow(() => assertExitExamReasonSupported(
    EXIT_EXAM_JUSTIFICATIONS.NOT_OFFERED, course(['fall']), terms,
  ));
});

test('Req 108: other explanations for a valid-placement problem remain reviewable', () => {
  assert.doesNotThrow(() => assertExitExamReasonSupported(
    EXIT_EXAM_JUSTIFICATIONS.NO_VALID_PLACEMENT, course(['spring']), terms,
  ));
});
