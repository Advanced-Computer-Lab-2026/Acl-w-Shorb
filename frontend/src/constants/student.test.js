// Run from frontend/: node --test src/constants/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  WORKFLOW_STATUS_LABELS, BLOCKING_STEP_LABELS, NORMAL_WORKFLOW_STATUSES, labelFor, optionsFrom,
} from './student.js';

test('labels keep their exact wording (no "Ready For Student Review")', () => {
  assert.equal(labelFor(WORKFLOW_STATUS_LABELS, 'ready_for_student_review'), 'Ready for Student Review');
  assert.equal(labelFor(BLOCKING_STEP_LABELS, 'advisor_build_draft'), 'Advisor builds draft');
});

test('unknown and empty values still read well', () => {
  assert.equal(labelFor(WORKFLOW_STATUS_LABELS, 'brand_new_status'), 'Brand new status');
  assert.equal(labelFor(WORKFLOW_STATUS_LABELS, null), '—');
});

test('select options follow the label order and can be narrowed', () => {
  assert.equal(optionsFrom(WORKFLOW_STATUS_LABELS).length, 15);
  const advising = optionsFrom(WORKFLOW_STATUS_LABELS, Object.keys(WORKFLOW_STATUS_LABELS).filter((k) => !NORMAL_WORKFLOW_STATUSES.includes(k)));
  assert.equal(advising.length, 10);
  assert.deepEqual(advising[0], { value: 'not_started', label: 'Not Started' });
});
