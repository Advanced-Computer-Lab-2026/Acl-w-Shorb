/**
 * University policy numbers that may change without a code or schema change
 * (Req 59, 60, 64, 83). Seed with DEFAULT_SETTINGS; read through a small cached
 * getter that falls back to DEFAULT_SETTINGS if a key is missing.
 */
import mongoose from 'mongoose';
import { ObjectId, baseOptions } from './_shared.js';

const { Schema } = mongoose;

const settingSchema = new Schema(
  {
    key: { type: String, required: true, unique: true, trim: true },
    value: { type: Schema.Types.Mixed, required: true },
    description: { type: String, trim: true },
    updatedBy: { type: ObjectId, ref: 'User' },
  },
  baseOptions,
);

const DEFAULT_SETTINGS = Object.freeze([
  {
    // Req 59. Semesters 1–2 are NOT specified in the sheet — add a row once the TA confirms.
    key: 'creditHours.standardAllowance',
    value: [
      { fromSemester: 3, toSemester: 4, hours: 34 },
      { fromSemester: 5, toSemester: 6, hours: 30 },
      { fromSemester: 7, toSemester: 7, hours: 28 },
      { fromSemester: 8, toSemester: 99, hours: 24 },
    ],
    description: 'Standard credit-hour allowance by semester (Req 59)',
  },
  { key: 'creditHours.probationReductionPercent', value: 25, description: 'Req 59 — result rounded UP' },
  { key: 'creditHours.maxTotal', value: 34, description: 'Req 83' },
  { key: 'creditHours.maxExtraIfNotGraduating', value: 3, description: 'Req 83' },
  { key: 'gpa.probationThreshold', value: 3.7, description: 'GPA >= 3.70 on the GUC scale = probation' },
  { key: 'pricing.repeatedCoursePerHour', value: 1000, description: 'EGP (Req 83)' },
  { key: 'pricing.newCoursePerHour', value: 800, description: 'EGP (Req 83)' },
  { key: 'graduation.deferralCompletedHoursThreshold', value: 157, description: 'Req 64' },
  { key: 'bachelor.maxCompanionCore', value: 2, description: 'Req 60' },
  { key: 'bachelor.maxCompanionHuma', value: 2, description: 'Req 60' },
  { key: 'probation.warningAfterConsecutiveSemesters', value: 2, description: 'Req 118' },
  // Summer course registration (Sprint 3): price per credit hour (the deposit is half), and the hour cap per round.
  { key: 'pricing.summerPerHour', value: 3000, description: 'EGP per credit hour of a summer course' },
  { key: 'creditHours.summerMax', value: 10, description: 'Summer hours per round' },
  { key: 'creditHours.summerMaxLastSummer', value: 12, description: 'Summer hours per round in the last summer (semester 8)' },
  { key: 'creditHours.summerMaxProbation', value: 8, description: 'Summer hours per round on probation' },
  { key: 'otp.ttlMinutes', value: 10 },
  { key: 'otp.maxAttempts', value: 5 },
]);

const Setting = mongoose.model('Setting', settingSchema);

export { Setting, DEFAULT_SETTINGS };
