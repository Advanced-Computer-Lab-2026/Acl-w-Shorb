/**
 * Sprint 3 B5 (Bachleor.md): a student's own topic proposal. One active (pending or accepted) proposal per
 * student per cycle. Accepting it creates a BachelorTopic reserved for the student.
 */
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import {
  ObjectId, baseOptions, personSnapshotSchema, statusHistorySchema,
} from './_shared.js';

const { Schema } = mongoose;
const L = E.BACHELOR_LIMITS;
const ACTIVE = [E.BACHELOR_PROPOSAL_STATUS.PENDING, E.BACHELOR_PROPOSAL_STATUS.ACCEPTED];

const bachelorProposalSchema = new Schema(
  {
    cycle: { type: ObjectId, ref: 'BachelorCycle', required: true },
    student: { type: ObjectId, ref: 'User', required: true },
    studentSnapshot: personSnapshotSchema,
    major: { type: String, enum: E.BACHELOR_MAJORS, required: true },

    title: { type: String, required: true, trim: true, minlength: L.TITLE_MIN, maxlength: L.TITLE_MAX },
    description: { type: String, required: true, trim: true, minlength: L.DESCRIPTION_MIN, maxlength: L.DESCRIPTION_MAX },
    supervisor: { type: ObjectId, ref: 'Instructor', required: true },
    coSupervisor: { type: ObjectId, ref: 'Instructor', default: null },
    type: { type: String, enum: E.values(E.BACHELOR_TOPIC_TYPES), required: true },
    location: { type: String, enum: E.values(E.BACHELOR_TOPIC_LOCATIONS), default: E.BACHELOR_TOPIC_LOCATIONS.CAIRO },
    partner: { type: String, trim: true, maxlength: L.PARTNER_MAX, default: '' },
    skills: [{ type: String, trim: true, maxlength: L.SKILL_MAX }],
    motivation: { type: String, required: true, trim: true, minlength: L.MOTIVATION_MIN, maxlength: L.MOTIVATION_MAX },

    status: { type: String, enum: E.values(E.BACHELOR_PROPOSAL_STATUS), default: E.BACHELOR_PROPOSAL_STATUS.PENDING },
    decision: {
      by: personSnapshotSchema,
      at: Date,
      note: { type: String, trim: true, maxlength: L.NOTE_MAX },
    },
    topic: { type: ObjectId, ref: 'BachelorTopic', default: null }, // set when accepted
    history: { type: [statusHistorySchema], default: [] },
  },
  baseOptions,
);

bachelorProposalSchema.index(
  { cycle: 1, student: 1 },
  { unique: true, partialFilterExpression: { status: { $in: ACTIVE } }, name: 'one_active_proposal_per_cycle' },
);
bachelorProposalSchema.index({ cycle: 1, status: 1, createdAt: -1 });

export default mongoose.model('BachelorProposal', bachelorProposalSchema);
