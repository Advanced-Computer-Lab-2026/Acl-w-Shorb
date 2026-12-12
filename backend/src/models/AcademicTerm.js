// Reqs 16, 17, 24. One document per (academic year, season). All deadline checks read from here.
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import { ObjectId, baseOptions } from './_shared.js';
import { termDateProblems } from '../utils/termRules.js';
import { effectiveDeadline } from '../utils/devDeadlines.js';

const { Schema } = mongoose;

const ACADEMIC_YEAR = /^\d{4}\/\d{4}$/; // "2026/2027"

const academicTermSchema = new Schema(
  {
    academicYear: {
      type: String, required: true, trim: true, match: [ACADEMIC_YEAR, 'Academic year must look like 2026/2027'],
    },
    season: { type: String, enum: E.values(E.SEASONS), required: true },
    name: { type: String, trim: true }, // auto: "Winter 2026/2027"

    termStart: { type: Date, required: true },
    termEnd: { type: Date, required: true },
    teachingStart: { type: Date, required: true },
    teachingEnd: { type: Date, required: true },
    advisingDeadline: { type: Date, required: true }, // blocks Req 40, 57, 62–82 after it
    swapDeadline: { type: Date, required: true },     // blocks Req 35, 37 after it

    // Next university installment used by deferred extra-hours charges (Req 92).
    installment: {
      label: { type: String, trim: true },
      dueDate: Date,
    },

    // Summer terms: when each registration round closes (services/summerRounds.js; end of June / July when not set).
    summerDeadlines: { round1: Date, round2: Date },
    // Summer terms: EGP per credit hour, fixed once the summer has a course (setting pricing.summerPerHour when not set).
    summerPricePerHour: { type: Number, min: 1 },

    timezone: { type: String, default: 'Africa/Cairo' }, // Req 116 recurring events
    isCurrent: { type: Boolean, default: false },

    createdBy: { type: ObjectId, ref: 'User' },
    updatedBy: { type: ObjectId, ref: 'User' },
  },
  baseOptions,
);

academicTermSchema.index({ academicYear: 1, season: 1 }, { unique: true });
academicTermSchema.index(
  { isCurrent: 1 },
  { unique: true, partialFilterExpression: { isCurrent: true }, name: 'one_current_term' },
);

academicTermSchema.pre('validate', function checkDates() {
  // Season windows, date order, deadline windows and installment (utils/termRules.js).
  termDateProblems(this).forEach(({ field, message }) => this.invalidate(field, message));
  // Summer registration for Round 1 closes before the term starts, so the term cannot be moved in front of it.
  if (this.summerDeadlines?.round1 && this.termStart <= this.summerDeadlines.round1) {
    this.invalidate('termStart', 'The term must start after Round 1 summer registration closes; move that deadline first');
  }
  // "2026/2027": the second year must directly follow the first.
  if (ACADEMIC_YEAR.test(this.academicYear || '')) {
    const [first, second] = this.academicYear.split('/').map(Number);
    if (second !== first + 1) this.invalidate('academicYear', 'Academic year must be two consecutive years, e.g. 2026/2027');
  }
  if (this.season && this.academicYear) {
    this.name = `${this.season[0].toUpperCase()}${this.season.slice(1)} ${this.academicYear}`;
  }
});

// effectiveDeadline = the stored deadline, unless DEV_DEADLINES_OPEN keeps it open (utils/devDeadlines.js).
academicTermSchema.methods.isBeforeAdvisingDeadline = function isBeforeAdvisingDeadline(now = new Date()) {
  return now <= effectiveDeadline(this, E.TERM_DEADLINES.ADVISING);
};
academicTermSchema.methods.isBeforeSwapDeadline = function isBeforeSwapDeadline(now = new Date()) {
  return now <= effectiveDeadline(this, E.TERM_DEADLINES.SWAP);
};

// Sent with every term (toJSON includes virtuals) so pages can hide actions whose deadline passed.
academicTermSchema.virtual('advisingOpen').get(function advisingOpen() {
  return this.isBeforeAdvisingDeadline();
});
academicTermSchema.virtual('swapOpen').get(function swapOpen() {
  return this.isBeforeSwapDeadline();
});
// When the actions really close; equals the stored deadline unless DEV_DEADLINES_OPEN is set.
academicTermSchema.virtual('advisingClosesAt').get(function advisingClosesAt() {
  return effectiveDeadline(this, E.TERM_DEADLINES.ADVISING);
});
academicTermSchema.virtual('swapClosesAt').get(function swapClosesAt() {
  return effectiveDeadline(this, E.TERM_DEADLINES.SWAP);
});

export default mongoose.model('AcademicTerm', academicTermSchema);
