import mongoose from 'mongoose';

const { Schema } = mongoose;

const connectionSchema = new Schema({
  _id: { type: Schema.Types.ObjectId, ref: 'User' },
  codeHash: String,
  expiresAt: Date,
  senderId: String,
  linkedAt: Date,
  linkMessageId: String,
});

connectionSchema.index({ codeHash: 1 }, { unique: true, sparse: true });
connectionSchema.index({ senderId: 1 }, { unique: true, sparse: true });

export default mongoose.model('WhatsAppConnection', connectionSchema);
