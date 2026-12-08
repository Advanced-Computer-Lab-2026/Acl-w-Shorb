/**
 * Sprint 3 B7 (Bachleor.md): the topic a student got. Created by the release (proposal / ranked /
 * no-preference) or by the Coordinator by hand (manual). Keeps what the assignment was based on.
 */
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import { ObjectId, baseOptions, personSnapshotSchema } from './_shared.js';

const { Schema } = mongoose;

const assignmentHistorySchema = new Schema(
  {
    action: { type: String, enum: ['assigned', 'reassigned', 'unassigned'], required: true },
    from: { type: ObjectId, ref: 'BachelorTopic', default: null },
    to: { type: ObjectId, ref: 'BachelorTopic', default: null },
    by: personSnapshotSchema, // empty = the release
    at: { type: Date, default: Date.now },
    reason: { type: String, trim: true, maxlength: E.BACHELOR_LIMITS.NOTE_MAX },
  },
  { _id: false },
);

const bachelorAssignmentSchema = new Schema(
  {
    cycle: { type: ObjectId, ref: 'BachelorCycle', required: true },
    student: { type: ObjectId, ref: 'User', required: true },
    studentSnapshot: personSnapshotSchema,
    topic: { type: ObjectId, ref: 'BachelorTopic', default: null }, // null = unassigned by the Coordinator
    matchType: { type: String, enum: E.values(E.BACHELOR_MATCH_TYPES), required: true },
    rankReceived: { type: Number, min: 1, default: null }, // ranked matches only
    gpaUsed: { type: Number, default: null },
    passedHoursUsed: { type: Number, default: null },
    rankingSnapshot: [{ type: ObjectId, ref: 'BachelorTopic' }],
    history: { type: [assignmentHistorySchema], default: [] },
  },
  baseOptions,
);

bachelorAssignmentSchema.index({ cycle: 1, student: 1 }, { unique: true, name: 'one_assignment_per_cycle' });
bachelorAssignmentSchema.index({ topic: 1 });

export default mongoose.model('BachelorAssignment', bachelorAssignmentSchema);
