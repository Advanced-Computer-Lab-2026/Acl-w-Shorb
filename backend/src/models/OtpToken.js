// Req 2. Password-reset OTP. Store only a hash of the code; TTL index deletes expired docs.
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import { ObjectId, optionsHiding } from './_shared.js';

const { Schema } = mongoose;

const otpTokenSchema = new Schema(
  {
    user: { type: ObjectId, ref: 'User', required: true },
    purpose: { type: String, enum: E.values(E.OTP_PURPOSES), default: E.OTP_PURPOSES.PASSWORD_RESET },
    codeHash: { type: String, required: true, select: false },
    expiresAt: { type: Date, required: true },
    attempts: { type: Number, default: 0, min: 0 },
    verifiedAt: Date, // correct code entered; the new password has not been set yet
    usedAt: Date,
  },
  { ...optionsHiding('codeHash'), timestamps: { createdAt: true, updatedAt: false } },
);

otpTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
otpTokenSchema.index({ user: 1, purpose: 1, createdAt: -1 });

export default mongoose.model('OtpToken', otpTokenSchema);
