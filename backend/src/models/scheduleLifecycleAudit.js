import * as E from '../constants/index.js';
import ScheduleActivity from './ScheduleActivity.js';
import { Student } from './User.js';
import httpError from '../utils/httpError.js';

function lifecycleEntry(before, after) {
  if (after.kind !== E.SCHEDULE_KINDS.ADVISING || before?.state === after.state) return null;
  const processing = after.state === E.SCHEDULE_STATES.PROCESSED;
  const reopening = before?.state === E.SCHEDULE_STATES.PROCESSED && after.state === E.SCHEDULE_STATES.DRAFT;
  if (!processing && !reopening) return null;
  const actor = processing ? after.processedBy : after.lastReopenedBy;
  if (!actor?.user || !actor.fullName || !actor.email || ![E.ROLES.ADVISOR, E.ROLES.COORDINATOR].includes(actor.role)) {
    throw httpError(400, 'Processing and reopening require the acting staff member snapshot');
  }
  if (reopening && !after.lastReopenReason?.trim()) throw httpError(400, 'A reopening reason is required');
  return {
    student: after.student, studentId: after.studentId, schedule: after._id, term: after.term,
    scheduleRevision: after.revision, actor,
    action: processing ? E.SCHEDULE_ACTIVITY_ACTIONS.PROCESSED : E.SCHEDULE_ACTIVITY_ACTIONS.REOPENED,
    at: processing ? after.processedAt || new Date() : after.lastReopenedAt || new Date(),
    ...(reopening ? { reason: after.lastReopenReason.trim() } : {}),
  };
}

const assertTransaction = (session) => {
  if (!session?.inTransaction()) throw httpError(409, 'Processing or reopening an advising schedule requires a database transaction');
};

async function snapshotStudentNames(entries, session) {
  const ids = [...new Set(entries.map((entry) => String(entry.student)))];
  const students = await Student.find({ _id: { $in: ids } }).select('_id fullName').session(session).lean();
  const names = new Map(students.map((student) => [String(student._id), student.fullName]));
  for (const entry of entries) {
    const name = names.get(String(entry.student));
    if (!name) throw httpError(404, 'Student not found when recording schedule activity');
    entry.studentName = name;
  }
}

// Package 16 owns lifecycle actions. This plugin records their transitions automatically
// in the same transaction; there is deliberately no public "add history" endpoint.
export default function scheduleLifecycleAudit(schema) {
  schema.pre('save', async function captureLifecycle() {
    // Initial imports/fixtures are historical records, not a lifecycle action.
    // Real processing/reopening changes the draft created by the lifecycle package.
    if (this.isNew || this.kind !== E.SCHEDULE_KINDS.ADVISING || !this.isModified('state')) return;
    const session = this.$session();
    const before = await this.constructor.findById(this._id).session(session || null).lean();
    this.$locals.lifecycleEntry = lifecycleEntry(before, this.toObject());
    if (this.$locals.lifecycleEntry) {
      assertTransaction(session);
      await snapshotStudentNames([this.$locals.lifecycleEntry], session);
    }
  });
  schema.post('save', async function appendLifecycle() {
    if (!this.$locals.lifecycleEntry) return;
    await ScheduleActivity.create([this.$locals.lifecycleEntry], { session: this.$session() });
    delete this.$locals.lifecycleEntry;
  });
  const operations = ['updateOne', 'updateMany', 'findOneAndUpdate'];
  schema.pre(operations, async function captureQueryLifecycle() {
    const update = this.getUpdate() || {};
    const fields = update.$set || update;
    if (fields.state === undefined) return;
    const { session, sort, collation } = this.getOptions();
    const query = this.op === 'updateMany' ? this.model.find(this.getFilter()) : this.model.findOne(this.getFilter());
    // Match the write's document selection before taking the audit snapshot.
    if (sort && this.op !== 'updateMany') query.sort(sort);
    if (collation) query.collation(collation);
    const found = await query.session(session || null).lean();
    const documents = Array.isArray(found) ? found : found ? [found] : [];
    this.lifecycleEntries = documents.map((before) => lifecycleEntry(before, {
      ...before, ...fields, revision: fields.revision ?? ((before.revision || 1) + (update.$inc?.revision || 0)),
    })).filter(Boolean);
    if (this.lifecycleEntries.length) {
      assertTransaction(session);
      await snapshotStudentNames(this.lifecycleEntries, session);
    }
  });
  schema.post(operations, async function appendQueryLifecycle() {
    if (!this.lifecycleEntries?.length) return;
    await ScheduleActivity.create(this.lifecycleEntries, { session: this.getOptions().session });
  });
}
