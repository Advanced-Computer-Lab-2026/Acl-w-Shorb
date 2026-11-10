import test from 'node:test';
import assert from 'node:assert/strict';
import scheduleLifecycleAudit from './scheduleLifecycleAudit.js';
import { Student } from './User.js';
import ScheduleActivity from './ScheduleActivity.js';
import { activityCsvRow } from '../services/scheduleActivityService.js';

const actor = { user: 'staff', fullName: 'Dr. Mona', email: 'mona@guc.edu.eg', role: 'advisor' };
const session = { inTransaction: () => true };
const schedule = { _id: 'schedule', student: 'student', studentId: '64-12345', term: 'term', kind: 'advising', state: 'processed', revision: 1, processedBy: actor };

function hooks() {
  const pre = {}, post = {};
  scheduleLifecycleAudit({
    pre(operations, fn) { for (const op of [operations].flat()) pre[op] = fn; },
    post(operations, fn) { for (const op of [operations].flat()) post[op] = fn; },
  });
  return { pre, post };
}

function mockNames(t, students) {
  return t.mock.method(Student, 'find', () => ({
    select() { return this; },
    session(value) { assert.equal(value, session); return this; },
    lean: async () => students,
  }));
}

test('saving a processed schedule records a student-name snapshot for the UI and CSV', async (t) => {
  const { pre, post } = hooks();
  const student = { _id: 'student', fullName: 'Sara Hassan' };
  mockNames(t, [student]);
  let recorded;
  t.mock.method(ScheduleActivity, 'create', async (entries, options) => {
    assert.equal(options.session, session);
    recorded = entries[0];
  });
  const doc = {
    ...schedule, isNew: false, $locals: {}, isModified: () => true,
    $session: () => session, toObject: () => schedule,
    constructor: { findById: () => ({ session() { return this; }, lean: async () => ({ state: 'ready_for_review' }) }) },
  };
  await pre.save.call(doc);
  await post.save.call(doc);
  student.fullName = 'Changed later';
  assert.equal(recorded.studentName, 'Sara Hassan');
  assert.match(activityCsvRow(recorded), /"Sara Hassan"/);
});

test('bulk reopening snapshots each student name in the same transaction using one lookup', async (t) => {
  const { pre, post } = hooks();
  const lookup = mockNames(t, [{ _id: 'student', fullName: 'Sara Hassan' }, { _id: 'other', fullName: 'Omar Adel' }]);
  const documents = [schedule, { ...schedule, _id: 'schedule2', student: 'other', studentId: '64-12346' }];
  let recorded;
  t.mock.method(ScheduleActivity, 'create', async (entries) => { recorded = entries; });
  const query = {
    op: 'updateMany', getFilter: () => ({}), getOptions: () => ({ session }),
    getUpdate: () => ({ $set: { state: 'draft', lastReopenedBy: actor, lastReopenReason: 'Correct tutorial' } }),
    model: { find: () => ({ session() { return this; }, lean: async () => documents }) },
  };
  await pre.updateMany.call(query);
  await post.updateMany.call(query);
  assert.equal(lookup.mock.callCount(), 1);
  assert.deepEqual(recorded.map((entry) => entry.studentName), ['Sara Hassan', 'Omar Adel']);
  assert.ok(recorded.every((entry) => entry.action === 'reopened'));
});
