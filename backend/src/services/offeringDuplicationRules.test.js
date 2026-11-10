import test from 'node:test';
import assert from 'node:assert/strict';
import { buildOfferingCopies, flagCopiedConflicts, summarizeOfferingPreview } from './offeringDuplicationRules.js';
import { previewDuplicateOfferings, duplicateOfferings } from './offeringDuplicationService.js';
import { AcademicTerm, CourseOffering, Section } from '../models/index.js';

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

test('preview flags both offerings in a candidate pair and counts skipped courses separately', () => {
  const originals = [...source, { ...source[0], _id: 'other', course: 'other-course', courseCode: 'CSEN 705' }, { ...source[0], _id: 'skip', course: 'existing-course' }];
  const slots = [...sections, { ...sections[0], _id: 'other-slot', offering: 'other', course: 'other-course' }];
  const copies = buildOfferingCopies(originals, slots, [{ course: 'existing-course' }], 'target', 'admin');
  flagCopiedConflicts(copies, [], []);
  const preview = summarizeOfferingPreview(originals, slots, copies);
  assert.deepEqual(preview.counts, { total: 3, ready: 0, conflicts: 2, skipped: 1 });
  for (const offering of preview.offerings.slice(0, 2)) {
    assert.deepEqual(new Set(offering.conflicts.map((c) => c.type)), new Set(['room', 'instructor']));
    assert.equal(offering.sectionCount, 1);
    assert.equal(offering.totalCapacity, 40);
  }
  assert.deepEqual(summarizeOfferingPreview([], [], { offerings: [] }).counts, { total: 0, ready: 0, conflicts: 0, skipped: 0 });
});

test('preview and copy reject invalid term IDs before touching the database', async () => {
  for (const service of [previewDuplicateOfferings, duplicateOfferings]) {
    await assert.rejects(service({}, {}), /Choose valid/);
    await assert.rejects(service(null, {}), /Choose valid/);
    await assert.rejects(service({ sourceTerm: 'a'.repeat(24), targetTerm: 'a'.repeat(24) }, {}), /must be different/);
  }
});

test('preview reads current offerings without writing and detects newly occupied courses', async (t) => {
  const sourceId = 'a'.repeat(24);
  const targetId = 'b'.repeat(24);
  const query = (data) => ({ session() { return this; }, async lean() { return data; } });
  let existing = [];
  t.mock.method(AcademicTerm, 'findById', (id) => query({ _id: id, name: id, termStart: new Date(id === sourceId ? '2098-01-01' : '2099-01-01'), termEnd: new Date('2100-01-01') }));
  t.mock.method(CourseOffering, 'find', ({ term }) => query(term === sourceId ? source : existing));
  t.mock.method(Section, 'find', ({ offering }) => query(offering ? sections : []));
  const writes = t.mock.method(CourseOffering, 'insertMany', () => assert.fail('Preview must not write'));
  const sectionWrites = t.mock.method(Section, 'insertMany', () => assert.fail('Preview must not write'));
  const body = { sourceTerm: sourceId, targetTerm: targetId };
  assert.equal((await previewDuplicateOfferings(body, { _id: 'admin' })).counts.ready, 1);
  existing = [{ course: 'course' }];
  const refreshed = await previewDuplicateOfferings(body, { _id: 'admin' });
  assert.equal(refreshed.counts.ready, 0);
  assert.equal(refreshed.counts.skipped, 1);
  assert.equal(writes.mock.callCount(), 0);
  assert.equal(sectionWrites.mock.callCount(), 0);
});
