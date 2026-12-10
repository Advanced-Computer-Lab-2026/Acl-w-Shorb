// Entry point: load .env, connect to MongoDB, then start the HTTP server.
import 'dotenv/config';
import app from './app.js';
import connectDB from './config/db.js';
import { syncCurrentTerm } from './services/termService.js';
import { startNotificationJobs } from './services/notificationJobs.js';
import { startWhatsAppReminderJobs } from './services/whatsappReminders.js';
import { startWhatsAppInbox } from './services/whatsappInbox.js';
import { classesForDay } from './services/whatsappService.js';
import { startBachelorJobs } from './services/bachelorReleaseService.js';
import Notification from './models/Notification.js';
import WhatsAppInboundMessage from './models/WhatsAppInboundMessage.js';
import { removeLegacySwapRequestIndex } from './models/SwapRequest.js';
import { warnDevDeadlines } from './utils/devDeadlines.js';

const PORT = process.env.PORT || 5000;

try {
  if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET is not set. Add it to backend/.env');
  const connection = await connectDB();
  console.log(`MongoDB connected: ${connection.name}`);
  await removeLegacySwapRequestIndex();
  // The current academic term follows the calendar (Req 16, 17): check now and every 5 minutes.
  await syncCurrentTerm();
  await Notification.init();
  if (process.env.WHATSAPP_PHONE_NUMBER_ID && process.env.WHATSAPP_ACCESS_TOKEN) await WhatsAppInboundMessage.init();
  startNotificationJobs();
  startWhatsAppReminderJobs(classesForDay);
  startWhatsAppInbox();
  startBachelorJobs(); // Sprint 3 B7: releases bachelor topics on their release date (every minute)
  setInterval(() => syncCurrentTerm().catch((err) => console.error(`Current term check failed: ${err.message}`)), 5 * 60 * 1000).unref();
  app.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));
  warnDevDeadlines();
} catch (err) {
  console.error(`Could not start the server: ${err.message}`);
  process.exit(1);
}
