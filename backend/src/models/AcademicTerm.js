// Reqs 16, 17, 24. One document per (academic year, season). All deadline checks read from here.
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import { ObjectId, baseOptions } from './_shared.js';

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
  const after = (a, b) => this[a] && this[b] && this[a] > this[b];
  if (after('termStart', 'termEnd')) this.invalidate('termEnd', 'Term end must be after term start');
  if (after('teachingStart', 'teachingEnd')) this.invalidate('teachingEnd', 'Teaching end must be after teaching start');
  if (after('termStart', 'teachingStart')) this.invalidate('teachingStart', 'Teaching must start within the term');
  if (after('teachingEnd', 'termEnd')) this.invalidate('teachingEnd', 'Teaching must end within the term');
  // Req 16: a deadline cannot be after its term ends. It may fall before the term starts, because
  // advising and swaps happen ahead of teaching.
  if (after('advisingDeadline', 'termEnd')) {
    this.invalidate('advisingDeadline', 'The advising deadline must be on or before the term end');
  }
  if (after('swapDeadline', 'termEnd')) {
    this.invalidate('swapDeadline', 'The swap deadline must be on or before the term end');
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

academicTermSchema.methods.isBeforeAdvisingDeadline = function isBeforeAdvisingDeadline(now = new Date()) {
  return now <= this.advisingDeadline;
};
academicTermSchema.methods.isBeforeSwapDeadline = function isBeforeSwapDeadline(now = new Date()) {
  return now <= this.swapDeadline;
};

// Sent with every term (toJSON includes virtuals) so pages can hide actions whose deadline passed.
academicTermSchema.virtual('advisingOpen').get(function advisingOpen() {
  return this.isBeforeAdvisingDeadline();
});
academicTermSchema.virtual('swapOpen').get(function swapOpen() {
  return this.isBeforeSwapDeadline();
});

export default mongoose.model('AcademicTerm', academicTermSchema);
