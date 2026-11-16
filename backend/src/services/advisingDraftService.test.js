// Run from backend/: node --test src/services/advisingDraftService.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../constants/index.js';
import { assertMandatorySelectedFirst, removeEligibleScheduleItem } from './advisingDraftService.js';

test('Req 63: eligible courses cannot be added until offered mandatory courses are selected', () => {
  const ctx = {
    mandatory: [{ courseId: 'mandatory-course', courseCode: 'CSEN 100' }],
    offeredCourseIds: new Set(['mandatory-course']),
  };
  const draft = { items: [] };

  assert.throws(
    () => assertMandatorySelectedFirst(ctx, draft),
    (error) => error.status === 409 && /CSEN 100/.test(error.message),
  );
  draft.items.push({ course: 'mandatory-course', state: E.SCHEDULE_ITEM_STATES.ACTIVE });
  assert.doesNotThrow(() => assertMandatorySelectedFirst(ctx, draft));
});

test('Req 72: removes only a non-mandatory eligible item', () => {
  const eligible = { _id: 'eligible-item', courseCode: 'CSEN 500', source: E.SCHEDULE_ITEM_SOURCES.ELIGIBLE };
  const items = {
    id(id) { return [eligible].find((item) => item._id === id); },
    pull(value) { this.removed = value._id; },
  };
  const draft = { items };

  assert.equal(removeEligibleScheduleItem(draft, eligible._id), 'CSEN 500');
  assert.equal(items.removed, eligible._id);
});

test('Req 72: refuses mandatory, project, and missing schedule items', () => {
  const itemsById = new Map([
    ['mandatory', { _id: 'mandatory', courseCode: 'CSEN 100', source: E.SCHEDULE_ITEM_SOURCES.MANDATORY, isMandatory: true }],
    ['project', { _id: 'project', courseCode: 'CSEN 490', source: E.SCHEDULE_ITEM_SOURCES.BACHELOR_PROJECT, isMandatory: false }],
  ]);
  const draft = {
    items: {
      id(id) { return itemsById.get(id); },
      pull() { assert.fail('A protected item must not be removed'); },
    },
  };

  for (const id of ['mandatory', 'project']) {
    assert.throws(
      () => removeEligibleScheduleItem(draft, id),
      (error) => error.status === 409,
    );
  }
  assert.throws(
    () => removeEligibleScheduleItem(draft, 'missing'),
    (error) => error.status === 404,
  );
});
