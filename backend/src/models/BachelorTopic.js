/**
 * Sprint 3 B2 (Bachleor.md): one bachelor topic of a cycle. Created by a Coordinator / Admin (by hand or from an
 * .xlsx import, B3) or from an accepted student proposal (B5: source 'proposal', reserved for its author).
 * What may change depends on the cycle's stage (services/bachelorRules.topicPermissions).
 */
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import { ObjectId, baseOptions, personSnapshotSchema } from './_shared.js';
import { titleKey, topicFieldProblems } from '../services/bachelorRules.js';

const { Schema } = mongoose;
const L = E.BACHELOR_LIMITS;

const bachelorTopicSchema = new Schema(
  {
    cycle: { type: ObjectId, ref: 'BachelorCycle', required: true },
    title: { type: String, required: true, trim: true, maxlength: L.TITLE_MAX },
    titleKey: { type: String, required: true }, // lower-case, single-spaced: unique per cycle
    description: { type: String, required: true, trim: true, maxlength: L.DESCRIPTION_MAX },
    majors: [{ type: String, enum: E.BACHELOR_MAJORS }],
    supervisor: { type: ObjectId, ref: 'Instructor', required: true },   // a doctor
    coSupervisor: { type: ObjectId, ref: 'Instructor', default: null },  // a TA, optional
    capacity: { type: Number, required: true, default: 1 },
    assignedCount: { type: Number, default: 0, min: 0 }, // B7: changed only together with a BachelorAssignment
    type: { type: String, enum: E.values(E.BACHELOR_TOPIC_TYPES), required: true },
    location: { type: String, enum: E.values(E.BACHELOR_TOPIC_LOCATIONS), default: E.BACHELOR_TOPIC_LOCATIONS.CAIRO },
    partner: { type: String, trim: true, default: '' },
    skills: [{ type: String, trim: true, maxlength: L.SKILL_MAX }],
    recommendedCourses: [{ type: ObjectId, ref: 'Course' }],

    status: { type: String, enum: E.values(E.BACHELOR_TOPIC_STATUS), default: E.BACHELOR_TOPIC_STATUS.DRAFT },
    source: { type: String, enum: E.values(E.BACHELOR_TOPIC_SOURCES), default: E.BACHELOR_TOPIC_SOURCES.CATALOG },
    reservedFor: { type: ObjectId, ref: 'User', default: null },          // B5 accepted proposal's author
    proposal: { type: ObjectId, ref: 'BachelorProposal', default: null },
    publishedAt: { type: Date, default: null }, // first time it was opened to students
    withdrawal: {
      at: Date,
      by: personSnapshotSchema,
      note: { type: String, trim: true, maxlength: L.NOTE_MAX },
    },

    createdBy: personSnapshotSchema,
    updatedBy: personSnapshotSchema,
  },
  baseOptions,
);

bachelorTopicSchema.index({ cycle: 1, titleKey: 1 }, { unique: true, name: 'unique_title_per_cycle' });
bachelorTopicSchema.index({ cycle: 1, status: 1, majors: 1 });
bachelorTopicSchema.index({ supervisor: 1, cycle: 1 });

bachelorTopicSchema.pre('validate', function checkTopic() {
  if (this.title != null) this.titleKey = titleKey(this.title);
  topicFieldProblems(this.toObject()).forEach(({ field, message }) => this.invalidate(field, message));
  if (this.source === E.BACHELOR_TOPIC_SOURCES.PROPOSAL && (!this.reservedFor || this.capacity !== 1 || this.majors.length !== 1)) {
    this.invalidate('reservedFor', 'A proposal topic is reserved for its one author (capacity 1, one major)');
  }
  if (this.assignedCount > this.capacity) this.invalidate('assignedCount', 'More students are assigned than the capacity allows');
});

export default mongoose.model('BachelorTopic', bachelorTopicSchema);
