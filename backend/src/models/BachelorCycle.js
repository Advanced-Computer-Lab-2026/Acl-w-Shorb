/**
 * Sprint 3 B1 (Bachleor.md): the bachelor-topic process for one bachelor term (always the next Winter / Spring
 * term). Its stage (draft, upcoming, open, ranking only, closed, released) is COMPUTED from the dates below and
 * the two manual steps, publishedAt and release.releasedAt (services/bachelorRules.cycleStage).
 */
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import { ObjectId, baseOptions, personSnapshotSchema } from './_shared.js';
import { cycleDateProblems, cycleSettingProblems } from '../services/bachelorRules.js';

const { Schema } = mongoose;

const bachelorCycleSchema = new Schema(
  {
    term: { type: ObjectId, ref: 'AcademicTerm', required: true },
    termName: { type: String, trim: true }, // snapshot for lists, e.g. "Spring 2026/2027"

    opensAt: { type: Date, required: true },
    proposalDeadline: { type: Date, required: true },
    rankingDeadline: { type: Date, required: true },
    releaseAt: { type: Date, required: true },

    rankCount: { type: Number, default: E.BACHELOR_LIMITS.RANK_COUNT },
    maxStudentsPerSupervisor: { type: Number, default: null }, // null = no limit

    publishedAt: { type: Date, default: null },
    publishedBy: personSnapshotSchema,
    // B7: set once, by the release job or "Release now", behind a conditional update (never runs twice).
    release: {
      startedAt: { type: Date, default: null },
      releasedAt: { type: Date, default: null },
      by: personSnapshotSchema, // empty = the automatic release
    },

    createdBy: personSnapshotSchema,
    updatedBy: personSnapshotSchema,
  },
  baseOptions,
);

bachelorCycleSchema.index({ term: 1 }, { unique: true, name: 'one_cycle_per_term' });
bachelorCycleSchema.index({ publishedAt: 1, releaseAt: 1 });

// The release-before-term-start rule needs the term, so the service checks it; the order and settings are kept here.
bachelorCycleSchema.pre('validate', function checkCycle() {
  [...cycleDateProblems(this), ...cycleSettingProblems(this)].forEach(({ field, message }) => this.invalidate(field, message));
});

export default mongoose.model('BachelorCycle', bachelorCycleSchema);
