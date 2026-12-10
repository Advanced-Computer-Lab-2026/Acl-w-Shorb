// Reqs 1–15, 50–53, 59, 89, 118. One `users` collection, two discriminators.
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import { ObjectId, optionsHiding, money, personSnapshotSchema } from './_shared.js';

const { Schema } = mongoose;

const STUDENT_EMAIL = /^[^\s@]+@student\.guc\.edu\.eg$/i;
const STAFF_EMAIL = /^[^\s@]+@guc\.edu\.eg$/i;
// Sheet says "XX-XXXX" but its own example is 64-12345, so 4 or 5 digits are accepted.
const STUDENT_ID = /^\d{2}-\d{4,5}$/;

/* ------------------------------------------------------------------ */
/* Base user (Req 1–5, 10)                                             */
/* ------------------------------------------------------------------ */
const userSchema = new Schema(
  {
    fullName: { type: String, required: true, trim: true, maxlength: 150 },
    email: { type: String, required: true, unique: true, trim: true, lowercase: true },

    // No sign-up: accounts are seeded. Hash with bcrypt/argon2 in the service layer.
    passwordHash: { type: String, required: true, select: false },
    passwordChangedAt: { type: Date, select: false },
    // Increment on password reset / "log out everywhere" to invalidate issued JWTs (Req 2, 3).
    tokenVersion: { type: Number, default: 0, select: false },

    role: { type: String, enum: E.values(E.ROLES), required: true },

    // Req 10: deactivation blocks login but never deletes history.
    accountStatus: {
      type: String,
      enum: E.values(E.ACCOUNT_STATUS),
      default: E.ACCOUNT_STATUS.ACTIVE,
    },
    accountStatusChangedAt: Date,
    accountStatusChangedBy: { type: ObjectId, ref: 'User' },

    lastLoginAt: Date,
    whatsappSettings: {
      type: new Schema({
        reminders: { type: Map, of: Boolean },
        notes: { type: String, maxlength: 4000 },
      }, { _id: false }),
      select: false,
    },
  },
  { ...optionsHiding('passwordHash', 'passwordChangedAt', 'tokenVersion'), discriminatorKey: 'kind', collection: 'users' },
);

/*
 * All indexes live on the base schema (one physical collection). Student-only
 * indexes are partial so staff documents (no studentId) never collide.
 *
 * Search tip (Req 7, 51): $text does whole-word matching only. For
 * "type 64-12 and see results" use an anchored, escaped regex on
 * studentId / email and $text or regex on fullName.
 */
const STUDENTS_ONLY = { partialFilterExpression: { kind: E.USER_KINDS.STUDENT } };

userSchema.index({ fullName: 'text', email: 'text', studentId: 'text' }, {
  name: 'user_text_search',
  weights: { studentId: 10, email: 5, fullName: 3 },
});
userSchema.index({ role: 1, accountStatus: 1 });
userSchema.index({ studentId: 1 }, { unique: true, ...STUDENTS_ONLY, name: 'uniq_student_id' });
userSchema.index({ studentType: 1, major: 1, currentSemester: 1 }, STUDENTS_ONLY);
userSchema.index({ assignedAdvisor: 1, studentType: 1 }, STUDENTS_ONLY);
userSchema.index({ academicStanding: 1, studentType: 1 }, STUDENTS_ONLY);
userSchema.index({ 'workflow.status': 1, 'workflow.blockingStep': 1 }, STUDENTS_ONLY);
userSchema.index({ 'workflow.pendingRequestTypes': 1 }, STUDENTS_ONLY);
userSchema.index({ role: 1, 'advising.isMember': 1 });

userSchema.virtual('isActive').get(function isActive() {
  return this.accountStatus === E.ACCOUNT_STATUS.ACTIVE;
});

// Role/kind consistency + Req 1 email-domain rule.
userSchema.pre('validate', function checkRoleAndEmail() {
  if (this.kind === E.USER_KINDS.STUDENT) this.role = E.ROLES.STUDENT;
  if (this.kind === E.USER_KINDS.STAFF && this.role === E.ROLES.STUDENT) {
    this.invalidate('role', 'Staff cannot have the student role');
  }
  if (!this.email || !this.role) return;
  const ok = this.role === E.ROLES.STUDENT ? STUDENT_EMAIL.test(this.email) : STAFF_EMAIL.test(this.email);
  if (!ok) {
    this.invalidate(
      'email',
      this.role === E.ROLES.STUDENT
        ? `Student emails must end with ${E.EMAIL_DOMAINS.STUDENT}`
        : `Staff emails must end with ${E.EMAIL_DOMAINS.STAFF}`,
    );
  }
});

const User = mongoose.model('User', userSchema);

/* ------------------------------------------------------------------ */
/* Student (Req 4, 6, 8, 14, 15, 50–59, 89, 118)                       */
/* ------------------------------------------------------------------ */
const advisorAssignmentSchema = new Schema(
  {
    advisor: { type: ObjectId, ref: 'User', required: true },
    assignedAt: { type: Date, default: Date.now },
    assignedBy: { type: ObjectId, ref: 'User' },
    unassignedAt: Date, // null = current advisor
    unassignedBy: { type: ObjectId, ref: 'User' },
  },
  { _id: false },
);

/**
 * Cached, SYSTEM-DERIVED workflow snapshot for the current term (Req 6, 8, 52, 122).
 * Lives on the student (not the schedule) so "Not Started" students — who have
 * no Schedule yet — still appear in lists and filters.
 * Written ONLY by workflowService.recompute(studentId) after every action.
 */
const workflowSchema = new Schema(
  {
    term: { type: ObjectId, ref: 'AcademicTerm', default: null },
    status: { type: String, enum: E.values(E.WORKFLOW_STATUS), default: null },
    blockingStep: { type: String, enum: [...E.values(E.BLOCKING_STEPS), null], default: null },
    pendingRequestTypes: [{ type: String, enum: E.values(E.PENDING_REQUEST_TYPES) }],
    updatedAt: Date, // Req 6 "last update time"
  },
  { _id: false },
);

const studentSchema = new Schema({
  studentId: {
    type: String,
    required: true,
    trim: true,
    match: [STUDENT_ID, 'Student ID must look like 55-0593 or 64-12345'],
  },
  studentType: {
    type: String,
    enum: E.values(E.STUDENT_TYPES),
    required: true,
    default: E.STUDENT_TYPES.NORMAL,
  },
  faculty: { type: String, enum: E.values(E.FACULTIES), default: E.FACULTIES.MET },
  major: { type: String, enum: E.values(E.MAJORS), required: true },
  // "Study group" in the Evaluation DB sheet = current semester (1st, 2nd …).
  currentSemester: { type: Number, required: true, min: 1, max: 12 },
  enrollmentStatus: {
    type: String,
    enum: E.values(E.ENROLLMENT_STATUS),
    default: E.ENROLLMENT_STATUS.ACTIVE,
  },

  /* Cached academic summary — recomputed from CourseAttempt / TermStanding.
     Never edited by hand in the UI. GUC scale: 0.7 best, 5.0 worst. */
  gpa: { type: Number, min: 0.7, max: 5.0 },
  completedCreditHours: { type: Number, default: 0, min: 0 },
  academicStanding: {
    type: String,
    enum: E.values(E.ACADEMIC_STANDING),
    default: E.ACADEMIC_STANDING.GOOD,
  },
  consecutiveProbationSemesters: { type: Number, default: 0, min: 0 }, // Req 118
  // Req 83 — derived from an ACCEPTED graduation plan (Req 113), not typed by staff.
  graduatingWithinOneYear: { type: Boolean, default: false },

  /* Advising (only meaningful when studentType === 'advising') */
  advisingReasons: [{ type: String, enum: E.values(E.ADVISING_REASONS) }],
  assignedAdvisor: { type: ObjectId, ref: 'User', default: null },
  advisorHistory: { type: [advisorAssignmentSchema], default: [] }, // Req 14

  transfer: {
    fromMajor: { type: String, trim: true },
    fromUniversity: { type: String, trim: true },
    transferredAt: Date,
  },

  workflow: { type: workflowSchema, default: () => ({}) },

  /* Req 60: the bachelor project registered for a later Winter / Spring term. It is added to that term's draft
     when the draft is created (services/advisingDraftService.js), then cleared. null = nothing registered. */
  bachelorProjectRegistration: {
    type: new Schema({
      term: { type: ObjectId, ref: 'AcademicTerm', required: true },
      season: { type: String, enum: [E.SEASONS.WINTER, E.SEASONS.SPRING], required: true },
      registeredBy: personSnapshotSchema,
      registeredAt: { type: Date, default: Date.now },
    }, { _id: false }),
    default: null,
  },

  /* Req 89. Change ONLY together with a WalletTransaction, inside a transaction:
       Student.findOneAndUpdate({ _id, walletBalance: { $gte: amount } },
                                { $inc: { walletBalance: -amount } }, { new: true, session })
     null => insufficient balance (no split payments). */
  walletBalance: money({ default: 0 }),
});

const Student = User.discriminator('Student', studentSchema, E.USER_KINDS.STUDENT);

/* ------------------------------------------------------------------ */
/* Staff: Advisor / Coordinator / Administrator (Req 11–13)            */
/* ------------------------------------------------------------------ */
const advisingMembershipEventSchema = new Schema(
  {
    action: { type: String, enum: ['added', 'removed'], required: true },
    by: { type: ObjectId, ref: 'User' },
    at: { type: Date, default: Date.now },
    emailNotifiedAt: Date, // Req 13
  },
  { _id: false },
);

const staffSchema = new Schema({
  title: { type: String, trim: true },
  department: { type: String, trim: true },
  // Req 11/12: an advisor account exists (seeded) but may be outside the advising system.
  advising: {
    isMember: { type: Boolean, default: false },
    history: { type: [advisingMembershipEventSchema], default: [] },
  },
});

const Staff = User.discriminator('Staff', staffSchema, E.USER_KINDS.STAFF);

export { User, Student, Staff, STUDENT_ID, STUDENT_EMAIL, STAFF_EMAIL };
