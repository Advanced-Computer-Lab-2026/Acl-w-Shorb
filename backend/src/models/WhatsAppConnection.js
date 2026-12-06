import mongoose from 'mongoose';

const { Schema } = mongoose;

const connectionSchema = new Schema({
  _id: { type: Schema.Types.ObjectId, ref: 'User' },
  codeHash: String,
  expiresAt: Date,
  senderId: String,
  linkedAt: Date,
  linkMessageId: String,
  changesCheckedAt: Date,
  lastInboundAt: Date,
  reminderRecipient: String,
  reminderRecipientType: { type: String, enum: ['to', 'recipient'] },
  classRemindersSince: Date,
  classRemindersChangedAt: Date,
  decisionRemindersSince: Date,
  decisionRemindersChangedAt: Date,
});

connectionSchema.index({ codeHash: 1 }, { unique: true, sparse: true });
connectionSchema.index({ senderId: 1 }, { unique: true, sparse: true });
connectionSchema.index({ lastInboundAt: 1 });

export default mongoose.model('WhatsAppConnection', connectionSchema);
