import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  _id: String,
  // A slot-change request can stay pending indefinitely, so its receipt has no expiry.
  expiresAt: { type: Date, expires: 0 },
});

// Reserving the event before send prevents duplicate reminders across workers and restarts.
export default mongoose.model('WhatsAppReminder', schema);
