/**
 * Req 116. OAuth connection only — never ask for or store a calendar password.
 * Encrypt tokens at the application layer (e.g. AES-256-GCM, key from .env)
 * BEFORE saving; they are select:false.
 */
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import { ObjectId, optionsHiding } from './_shared.js';

const { Schema } = mongoose;

const calendarConnectionSchema = new Schema(
  {
    user: { type: ObjectId, ref: 'User', required: true },
    provider: { type: String, enum: E.values(E.CALENDAR_PROVIDERS), required: true },
    providerAccountEmail: { type: String, trim: true, lowercase: true },
    calendarId: { type: String, trim: true, default: 'primary' },
    scopes: [String],

    encryptedAccessToken: { type: String, select: false },
    encryptedRefreshToken: { type: String, select: false },
    accessTokenExpiresAt: Date,

    status: { type: String, enum: ['connected', 'revoked', 'error'], default: 'connected' },
    lastSyncedAt: Date,
    lastSyncedScheduleRevision: Number,
    lastError: String,

    // Set while a sync or disconnect runs, so two never overlap (claimed with a conditional update).
    syncLock: { type: String, default: null },
    syncLockedAt: { type: Date, default: null },

    // Provider event id per section meeting, so re-sync updates instead of duplicating.
    events: [
      {
        _id: false,
        section: { type: ObjectId, ref: 'Section' },
        meeting: { type: ObjectId },
        providerEventId: { type: String },
      },
    ],
  },
  optionsHiding('encryptedAccessToken', 'encryptedRefreshToken'),
);

calendarConnectionSchema.index({ user: 1, provider: 1 }, { unique: true });

export default mongoose.model('CalendarConnection', calendarConnectionSchema);
