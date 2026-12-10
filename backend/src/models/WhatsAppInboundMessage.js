import mongoose from 'mongoose';

const { Schema } = mongoose;
const schema = new Schema({
  _id: String,
  message: {
    type: new Schema({
      from: String,
      from_user_id: String,
      timestamp: String,
      text: { body: String },
    }, { _id: false }),
  },
  state: { type: String, enum: ['queued', 'processing', 'sending', 'sent', 'ignored', 'failed', 'uncertain'], required: true },
  receivedAt: { type: Date, required: true },
  replyBy: Date,
  readyAt: Date,
  attempt: Number,
  claim: String,
  expiresAt: { type: Date, required: true, expires: 0 },
});

schema.index({ state: 1, readyAt: 1 });

export default mongoose.model('WhatsAppInboundMessage', schema);
