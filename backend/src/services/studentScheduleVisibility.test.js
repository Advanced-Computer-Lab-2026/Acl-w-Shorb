import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../constants/index.js';
import { studentScheduleVisibility } from './studentScheduleVisibility.js';

test('Req 31: advising students can read review-ready and processed advising schedules', () => {
  assert.deepEqual(studentScheduleVisibility({ studentType: E.STUDENT_TYPES.ADVISING }), {
    kind: E.SCHEDULE_KINDS.ADVISING,
    state: { $in: [E.SCHEDULE_STATES.READY_FOR_REVIEW, E.SCHEDULE_STATES.PROCESSED] },
  });
});

test('Req 31: normal students can read only processed standard schedules', () => {
  assert.deepEqual(studentScheduleVisibility({ studentType: E.STUDENT_TYPES.NORMAL }), {
    kind: E.SCHEDULE_KINDS.STANDARD,
    state: { $in: [E.SCHEDULE_STATES.PROCESSED] },
  });
});

test('Req 31: unknown student types fail closed', () => {
  assert.deepEqual(studentScheduleVisibility({}), { kind: { $exists: false }, state: { $in: [] } });
});
