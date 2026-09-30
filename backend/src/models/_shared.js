// Reusable schema pieces. Not a model itself.
import mongoose from 'mongoose';
import * as E from '../constants/index.js';

const { Schema } = mongoose;

const { ObjectId } = Schema.Types;

/** Default options for every top-level schema. */
const baseOptions = {
  timestamps: true,
  toJSON: { virtuals: true, versionKey: false },
  toObject: { virtuals: true },
};

/**
 * baseOptions whose JSON output (what res.json() sends) never contains the given
 * secret fields, even when a query explicitly selected them (e.g. login loads
 * '+passwordHash'). Server code can still read doc.passwordHash normally.
 */
const optionsHiding = (...secretFields) => ({
  ...baseOptions,
  toJSON: {
    ...baseOptions.toJSON,
    transform: (doc, ret) => {
      secretFields.forEach((f) => { delete ret[f]; });
      return ret;
    },
  },
});

/**
 * Keeps derived fields correct when documents change through updateOne /
 * updateMany / findOneAndUpdate (which skip 'validate' hooks).
 *   watched:  top-level paths whose change requires a recompute, e.g. ['items']
 *   compute:  (rawDoc) => the $set that brings the derived fields up to date
 * The follow-up write goes through the native driver so it cannot re-trigger
 * these hooks, and it joins the caller's session / transaction.
 */
function recomputeOnQueryUpdate(schema, watched, compute) {
  const ops = ['updateOne', 'updateMany', 'findOneAndUpdate'];
  schema.pre(ops, async function collectIds() {
    const update = JSON.stringify(this.getUpdate() || {});
    if (!watched.some((path) => update.includes(`"${path}`))) return;
    const { session } = this.getOptions();
    this.recomputeIds = await this.model.distinct('_id', this.getFilter()).session(session || null);
  });
  schema.post(ops, async function applyRecompute() {
    if (!this.recomputeIds?.length) return;
    const { session } = this.getOptions();
    const { collection } = this.model;
    const docs = await collection.find({ _id: { $in: this.recomputeIds } }, { session }).toArray();
    await Promise.all(docs.map((d) => collection.updateOne({ _id: d._id }, { $set: compute(d) }, { session })));
  });
}

/**
 * Money in EGP, max 2 decimals. Tolerant check because 0.29 * 100 is
 * 28.999999999999996 in JavaScript.
 */
const money = (extra = {}) => ({
  type: Number,
  min: 0,
  validate: {
    validator: (v) => v == null || Math.abs(Math.round(v * 100) - v * 100) < 1e-6,
    message: 'Amount must have at most 2 decimal places',
  },
  ...extra,
});

/**
 * Frozen copy of a person at the time of an action. Keeps history readable
 * after an advisor is removed or a user is renamed (Req 12, 123).
 */
const personSnapshotSchema = new Schema(
  {
    user: { type: ObjectId, ref: 'User' },
    fullName: { type: String, trim: true },
    email: { type: String, trim: true, lowercase: true },
    role: { type: String, enum: E.values(E.ROLES) },
    studentId: { type: String, trim: true }, // students only
  },
  { _id: false },
);

/** Coordinator / reviewer decision used by every approval-style request. */
const decisionSchema = new Schema(
  {
    status: {
      type: String,
      enum: E.values(E.DECISION_STATUS),
      default: E.DECISION_STATUS.PENDING,
      required: true,
    },
    decidedBy: personSnapshotSchema,
    decidedAt: Date,
    note: { type: String, trim: true, maxlength: 2000 },
  },
  { _id: false },
);

/** Append-only status history entry (Req 95 "decision history"). */
const statusHistorySchema = new Schema(
  {
    from: String,
    to: { type: String, required: true },
    by: personSnapshotSchema, // empty => system action
    at: { type: Date, default: Date.now },
    note: { type: String, trim: true, maxlength: 2000 },
  },
  { _id: false },
);

/**
 * One weekly meeting of a section. Minutes from midnight in the university
 * timezone (08:30 -> 510), so a clash check is:
 *   a.day === b.day && a.startMinute < b.endMinute && b.startMinute < a.endMinute
 */
const meetingSchema = new Schema(
  {
    day: { type: String, enum: E.WEEK_DAYS, required: true },
    startMinute: { type: Number, required: true, min: 0, max: 1439 },
    endMinute: { type: Number, required: true, min: 1, max: 1440 },
    room: { type: String, trim: true, required: true },
  },
  { _id: true },
);

meetingSchema.pre('validate', function checkTimes() {
  if (this.startMinute != null && this.endMinute != null && this.endMinute <= this.startMinute) {
    this.invalidate('endMinute', 'endMinute must be after startMinute');
  }
});

function minutesToHHmm(m) {
  if (m == null) return undefined;
  const h = String(Math.floor(m / 60)).padStart(2, '0');
  const mm = String(m % 60).padStart(2, '0');
  return `${h}:${mm}`;
}

meetingSchema.virtual('startTime').get(function startTime() { return minutesToHHmm(this.startMinute); });
meetingSchema.virtual('endTime').get(function endTime() { return minutesToHHmm(this.endMinute); });

/** Links a document to the entity that caused it (notifications, wallet tx …). */
const entityRefSchema = new Schema(
  {
    kind: { type: String, trim: true }, // model name, e.g. 'ExtraHoursRequest'
    id: { type: ObjectId },
  },
  { _id: false },
);

/**
 * "CSEN " + "703" -> "CSEN 703", "DMET603" -> "DMET 603".
 * Keeps case so "CHEMp 102" / "PHYSt 301" stay as written in the sheet.
 */
function normalizeCourseCode(v) {
  if (typeof v !== 'string') return v;
  const collapsed = v.trim().replace(/\s+/g, ' ');
  const m = collapsed.match(/^([A-Za-z]+)\s*(\d+[A-Za-z]?)$/);
  return m ? `${m[1]} ${m[2]}` : collapsed;
}

/** Sorted, '|'-joined course codes. Equal keys = identical subject sets (Req 34, 36, 37). */
function buildCourseSignature(codes) {
  return [...new Set((codes || []).map((c) => normalizeCourseCode(String(c)).toUpperCase()))]
    .sort()
    .join('|');
}

export {
  ObjectId,
  baseOptions,
  optionsHiding,
  recomputeOnQueryUpdate,
  money,
  personSnapshotSchema,
  decisionSchema,
  statusHistorySchema,
  meetingSchema,
  entityRefSchema,
  normalizeCourseCode,
  buildCourseSignature,
  minutesToHHmm,
};
