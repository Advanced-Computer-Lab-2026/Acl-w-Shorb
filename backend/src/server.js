// Entry point: load .env, connect to MongoDB, then start the HTTP server.
import 'dotenv/config';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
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
import { Appointment, OfficeHourSlot } from './models/index.js';
import { removeLegacySwapRequestIndex } from './models/SwapRequest.js';
import { warnDevDeadlines } from './utils/devDeadlines.js';
import * as E from './constants/index.js';
import { verifyAuthToken } from './utils/tokens.js';
import { AUTH_COOKIE } from './utils/tokens.js';
import { setSocketIO } from './services/appointmentService.js';

const PORT = process.env.PORT || 5000;

// Socket.io setup
const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: process.env.CLIENT_URL || 'http://localhost:5173',
    credentials: true,
  },
});

// Socket authentication middleware
io.use((socket, next) => {
  const token = socket.handshake.auth?.token || socket.handshake.headers?.cookie?.split('; ').find(c => c.startsWith(`${AUTH_COOKIE}=`))?.split('=')[1];
  if (!token) return next(new Error('Authentication required'));

  try {
    const payload = verifyAuthToken(token);
    socket.userId = payload.id;
    socket.userRole = payload.role;
    next();
  } catch {
    next(new Error('Invalid token'));
  }
});

// Room naming conventions:
// - advisor:{advisorId} - advisor's personal room for notifications
// - queue:{slotId}:{date} - live queue for a specific slot on a specific date
// - student:{studentId} - student's personal room

io.on('connection', (socket) => {
  console.log(`Socket connected: ${socket.userId} (${socket.userRole})`);

  // Join personal room
  socket.join(`${socket.userRole}:${socket.userId}`);

  // Advisor joins their queue rooms
  if (socket.userRole === E.ROLES.ADVISOR) {
    socket.on('join:queue', async ({ slotId, date } = {}, acknowledge) => {
      if (!slotId || !/^\d{4}-\d{2}-\d{2}$/.test(date || '')) {
        if (typeof acknowledge === 'function') acknowledge({ error: 'A valid slotId and date are required' });
        return;
      }

      try {
        const ownsSlot = await OfficeHourSlot.exists({ _id: slotId, advisor: socket.userId });
        if (!ownsSlot) {
          if (typeof acknowledge === 'function') acknowledge({ error: 'Not authorized to join this queue' });
          return;
        }
        const room = `queue:${slotId}:${date}`;
        await socket.join(room);
        if (typeof acknowledge === 'function') acknowledge({ success: true });
      } catch (error) {
        console.error(`Socket queue subscription failed: ${error.message}`);
        if (typeof acknowledge === 'function') acknowledge({ error: 'Could not join this queue' });
      }
    });

    socket.on('leave:queue', ({ slotId, date } = {}) => {
      if (!slotId || !/^\d{4}-\d{2}-\d{2}$/.test(date || '')) return;
      const room = `queue:${slotId}:${date}`;
      socket.leave(room);
    });
  }

  // Student joins their appointment room
  if (socket.userRole === E.ROLES.STUDENT) {
    socket.on('join:appointment', async ({ appointmentId } = {}, acknowledge) => {
      if (!appointmentId) {
        if (typeof acknowledge === 'function') acknowledge({ error: 'An appointmentId is required' });
        return;
      }

      try {
        const ownsAppointment = await Appointment.exists({ _id: appointmentId, student: socket.userId });
        if (!ownsAppointment) {
          if (typeof acknowledge === 'function') acknowledge({ error: 'Not authorized to join this appointment' });
          return;
        }
        await socket.join(`appointment:${appointmentId}`);
        if (typeof acknowledge === 'function') acknowledge({ success: true });
      } catch (error) {
        console.error(`Socket appointment subscription failed: ${error.message}`);
        if (typeof acknowledge === 'function') acknowledge({ error: 'Could not join this appointment' });
      }
    });
  }

  socket.on('disconnect', () => {
    console.log(`Socket disconnected: ${socket.userId}`);
  });
});

// Make io accessible to services/controllers
app.set('io', io);
setSocketIO(io);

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
  httpServer.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));
  warnDevDeadlines();
} catch (err) {
  console.error(`Could not start the server: ${err.message}`);
  process.exit(1);
}

// Export for use in services
export { io };