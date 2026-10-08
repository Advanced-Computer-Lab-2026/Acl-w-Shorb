/**
 * Reqs 57, 58, 62. One document per (student, term); overwritten on update.
 * updatedAt = "last update time" (Req 58). Preferences are advisory only.
 */
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import { ObjectId, baseOptions } from './_shared.js';

const { Schema } = mongoose;

const PREFERENCE_KINDS = Object.freeze([
  'preferred_day',
  'avoided_day',
  'preferred_time_range',
  'avoided_time_range',
  'preferred_group',
  'day_off',
]);

const preferenceItemSchema = new Schema(
  {
    kind: { type: String, enum: PREFERENCE_KINDS, required: true },
    priority: { type: Number, required: true, min: 1 }, // 1 = most important
    note: { type: String, trim: true, maxlength: 1000 },
    day: { type: String, enum: E.WEEK_DAYS },
    startMinute: { type: Number, min: 0, max: 1439 },
    endMinute: { type: Number, min: 1, max: 1440 },
    course: { type: ObjectId, ref: 'Course' }, // preferred_group
    componentType: { type: String, enum: E.values(E.COMPONENT_TYPES) },
    groupNumber: { type: Number, min: 1 },
  },
  { _id: true },
);

const schedulingPreferenceSchema = new Schema(
  {
    student: { type: ObjectId, ref: 'User', required: true },
    term: { type: ObjectId, ref: 'AcademicTerm', required: true },
    items: { type: [preferenceItemSchema], default: [] },
    note: { type: String, trim: true, maxlength: 1000 },
  },
  baseOptions,
);

schedulingPreferenceSchema.index({ student: 1, term: 1 }, { unique: true });

schedulingPreferenceSchema.pre('validate', function checkItems() {
  (this.items || []).forEach((it, i) => {
    const needsDay = ['preferred_day', 'avoided_day', 'day_off'].includes(it.kind);
    const needsRange = ['preferred_time_range', 'avoided_time_range'].includes(it.kind);
    if (needsDay && !it.day) this.invalidate(`items.${i}.day`, 'Day is required');
    if (needsRange && (it.startMinute == null || it.endMinute == null || it.endMinute <= it.startMinute)) {
      this.invalidate(`items.${i}.startMinute`, 'A valid time range is required');
    }
    if (it.kind === 'preferred_group' && it.groupNumber == null) {
      this.invalidate(`items.${i}.groupNumber`, 'Group number is required');
    }
  });
});

export default mongoose.model('SchedulingPreference', schedulingPreferenceSchema);
export { PREFERENCE_KINDS };
