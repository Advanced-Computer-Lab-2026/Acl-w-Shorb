import test from 'node:test';
import assert from 'node:assert/strict';
import { buildOfferingCopies, flagCopiedConflicts } from './offeringDuplicationRules.js';

const meeting = { day: 'SAT', startMinute: 600, endMinute: 690, room: 'C7.201' };
const source = [{ _id: 'old', course: 'course', courseCode: 'CSEN 704', status: 'published', publishedAt: new Date(), instructors: [{ fullName: 'Dr. Salma', email: 'salma@guc.edu.eg', kind: 'doctor' }], eligibleGroups: [{ major: 'CS', semester: 7 }] }];
const sections = [{ _id: 'old-slot', offering: 'old', course: 'course', type: 'lecture', groupNumber: 1, capacity: 40, assignedCount: 35, meetings: [meeting], instructor: source[0].instructors[0] }];

test('duplication preserves teaching data but resets seats, publication and identities', () => {
  const result = buildOfferingCopies(source, sections, [], 'target', 'admin');
  assert.equal(result.offerings[0].status, 'draft');
  assert.equal(result.offerings[0].publishedAt, undefined);
  assert.equal(result.offerings[0].duplicatedFrom, 'old');
  assert.notEqual(String(result.sections[0]._id), 'old-slot');
  assert.equal(result.sections[0].assignedCount, 0);
  assert.equal(result.sections[0].capacity, 40);
  assert.deepEqual(result.sections[0].meetings, [meeting]);
  assert.equal(result.sections[0].term, 'target');
});
test('existing target courses and their sections are skipped rather than overwritten', () => {
  const result = buildOfferingCopies(source, sections, [{ course: 'course' }], 'target', 'admin');
  assert.equal(result.offerings.length, 0);
  assert.equal(result.sections.length, 0);
  assert.equal(result.skipped.length, 1);
});
test('copied room and instructor clashes are flagged for review', () => {
  const result = buildOfferingCopies(source, sections, [], 'target', 'admin');
  const conflicts = flagCopiedConflicts(result, [{ ...sections[0], _id: 'existing-slot', offering: 'existing' }], [{ ...source[0], _id: 'existing' }]);
  assert.deepEqual(new Set(conflicts.map((c) => c.type)), new Set(['room', 'instructor']));
  assert.equal(result.offerings[0].conflictFlags.length, 2);
  assert.equal(result.offerings[0].status, 'draft');
});
