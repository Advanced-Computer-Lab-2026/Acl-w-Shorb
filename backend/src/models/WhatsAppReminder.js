import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  _id: String,
  expiresAt: { type: Date, required: true, expires: 0 },
});

// Reserving the event before send prevents duplicate reminders across workers and restarts.
export default mongoose.model('WhatsAppReminder', schema);
