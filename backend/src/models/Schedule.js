/**
 * The student's schedule for ONE term (Reqs 30–33, 49, 60, 62–82, 116).
 *   kind 'standard': normal student, created from a ScheduleGroup template.
 *   kind 'advising': built by an Advisor / Coordinator.
 * Both kinds share one model so the weekly view, PDF and calendar sync are written once.
 *
 * `state` drives what actions are allowed. The student-facing WORKFLOW status
 * is derived and cached on Student.workflow (Req 6, 122).
 */
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import {
  ObjectId, baseOptions, personSnapshotSchema, buildCourseSignature, recomputeOnQueryUpdate,
} from './_shared.js';

const { Schema } = mongoose;

const scheduleItemSchema = new Schema(
  {
    course: { type: ObjectId, ref: 'Course', required: true },
    courseCode: { type: String, required: true, trim: true },
    creditHours: { type: Number, required: true, min: 0 }, // snapshot at time of adding
    offering: { type: ObjectId, ref: 'CourseOffering', required: true },

    sections: {
      lecture: { type: ObjectId, ref: 'Section', default: null },
      tutorial: { type: ObjectId, ref: 'Section', default: null },
      lab: { type: ObjectId, ref: 'Section', default: null },
    },

    source: { type: String, enum: E.values(E.SCHEDULE_ITEM_SOURCES), required: true },
    isMandatory: { type: Boolean, default: false }, // Req 63
    isRepeated: { type: Boolean, default: false },  // pricing: EGP 1,000 vs 800 (Req 83)
    state: {
      type: String,
      enum: E.values(E.SCHEDULE_ITEM_STATES),
      default: E.SCHEDULE_ITEM_STATES.ACTIVE,
    },
    extraHoursRequest: { type: ObjectId, ref: 'ExtraHoursRequest', default: null },
    bachelorProjectSeason: { type: String, enum: [E.SEASONS.WINTER, E.SEASONS.SPRING] }, // Req 60

    addedBy: { type: ObjectId, ref: 'User' },
    addedAt: { type: Date, default: Date.now },
  },
  { _id: true },
);

const validationIssueSchema = new Schema(
  {
    code: { type: String, enum: E.values(E.VALIDATION_ISSUE_CODES), required: true },
    blocking: { type: Boolean, default: true },
    message: { type: String, required: true },
    course: { type: ObjectId, ref: 'Course' },
    section: { type: ObjectId, ref: 'Section' },
  },
  { _id: false },
);

const scheduleSchema = new Schema(
  {
    student: { type: ObjectId, ref: 'User', required: true },
    studentId: { type: String, required: true, trim: true }, // denormalised for search
    term: { type: ObjectId, ref: 'AcademicTerm', required: true },
    kind: { type: String, enum: E.values(E.SCHEDULE_KINDS), required: true },

    standardGroup: { type: ObjectId, ref: 'ScheduleGroup', default: null }, // normal students (Req 30)
    standardTutorial: { type: Number, min: 1, default: null }, // their tutorial in that group (Req 30, 34-37)

    items: { type: [scheduleItemSchema], default: [] },
    courseSignature: { type: String, default: '' }, // auto; swap matching (Req 34, 36)

    state: {
      type: String,
      enum: E.values(E.SCHEDULE_STATES),
      default: E.SCHEDULE_STATES.DRAFT,
    },
    // Updated when a student submits a slot-change request. It serializes that submission against
    // processing so a request cannot be committed after processing has checked the pending queue.
    slotChangeRequestVersion: { type: Number, default: 0, min: 0 },
    revision: { type: Number, default: 1, min: 1 }, // "schedule version" (Req 123); +1 on reopen

    // Req 59, 73 — computed snapshot so the UI need not recompute every render.
    credit: {
      standardAllowance: { type: Number, min: 0 }, // after probation cut
      approvedExtraHours: { type: Number, default: 0, min: 0 },
      selectedHours: { type: Number, default: 0, min: 0 }, // auto
    },

    // Req 79 — result of the last validation run.
    validation: {
      checkedAt: Date,
      isComplete: { type: Boolean, default: false },
      issues: { type: [validationIssueSchema], default: [] },
    },

    createdBy: personSnapshotSchema,
    readyForReviewAt: Date,
    readyForReviewBy: personSnapshotSchema,
    processedAt: Date,
    processedBy: personSnapshotSchema,
    lastReopenedAt: Date,
    lastReopenedBy: personSnapshotSchema,
    lastReopenReason: { type: String, trim: true }, // Req 82
  },
  { ...baseOptions, optimisticConcurrency: true },
);

// An advising student can have several schedule versions in a term, so uniqueness only applies to
// standard schedules: a normal student is in exactly one study group per term (Req 30).
scheduleSchema.index(
  { student: 1, term: 1 },
  { unique: true, partialFilterExpression: { kind: E.SCHEDULE_KINDS.STANDARD }, name: 'one_standard_schedule_per_term' },
);
// Req 62-74: at most one open (draft) advising schedule per student and term, so two staff members
// starting a draft at the same moment cannot create two (advisingDraftService.getOrCreateDraft).
scheduleSchema.index(
  { student: 1, term: 1 },
  {
    unique: true,
    partialFilterExpression: { kind: E.SCHEDULE_KINDS.ADVISING, state: E.SCHEDULE_STATES.DRAFT },
    name: 'one_open_advising_draft_per_term',
  },
);
scheduleSchema.index({ term: 1, kind: 1, state: 1 });
scheduleSchema.index({ term: 1, standardGroup: 1 });
scheduleSchema.index({ term: 1, courseSignature: 1, state: 1 });
scheduleSchema.index({ 'items.sections.lecture': 1 });
scheduleSchema.index({ 'items.sections.tutorial': 1 });
scheduleSchema.index({ 'items.sections.lab': 1 });

scheduleSchema.virtual('allowedHours').get(function allowedHours() {
  const c = this.credit || {};
  return (c.standardAllowance || 0) + (c.approvedExtraHours || 0);
});
scheduleSchema.virtual('extraHours').get(function extraHours() {
  const c = this.credit || {};
  return Math.max(0, (c.selectedHours || 0) - (c.standardAllowance || 0));
});
scheduleSchema.virtual('remainingHours').get(function remainingHours() {
  const c = this.credit || {};
  return (c.standardAllowance || 0) + (c.approvedExtraHours || 0) - (c.selectedHours || 0);
});
scheduleSchema.virtual('hasBlockingIssues').get(function hasBlockingIssues() {
  return (this.validation?.issues || []).some((i) => i.blocking);
});
// Req 31: incomplete drafts are hidden from students.
scheduleSchema.virtual('isVisibleToStudent').get(function isVisibleToStudent() {
  return this.state === E.SCHEDULE_STATES.READY_FOR_REVIEW || this.state === E.SCHEDULE_STATES.PROCESSED;
});

// Keep selectedHours + courseSignature in sync with non-revoked items.
function derivedFromItems(items) {
  const live = (items || []).filter((i) => i.state !== E.SCHEDULE_ITEM_STATES.REVOKED);
  return {
    'credit.selectedHours': live.reduce((sum, i) => sum + (i.creditHours || 0), 0),
    courseSignature: buildCourseSignature(live.map((i) => i.courseCode)),
  };
}

scheduleSchema.pre('validate', function recompute() {
  if (!this.isNew && !this.isModified('items')) return;
  this.set(derivedFromItems(this.items));
});
recomputeOnQueryUpdate(scheduleSchema, ['items'], (doc) => derivedFromItems(doc.items));

export default mongoose.model('Schedule', scheduleSchema);
