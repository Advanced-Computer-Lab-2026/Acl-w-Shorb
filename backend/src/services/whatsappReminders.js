import { ACCOUNT_STATUS, NOTIFICATION_TYPES, ROLES } from '../constants/index.js';
import { Notification, User, WhatsAppConnection, WhatsAppReminder } from '../models/index.js';
import { loadProcessedSchedule } from './calendarService.js';
import { sendWhatsAppText } from './whatsappDelivery.js';

const MINUTE = 60_000;
const WINDOW = 24 * 60 * MINUTE;
const LEAD = 30 * MINUTE;
const ALERT_INTERVAL = 5_000;
const ALERT_LOOKBACK = 2 * MINUTE;
const DECISION_NOTICES = [
  NOTIFICATION_TYPES.SLOT_CHANGE_DECIDED, NOTIFICATION_TYPES.EXIT_EXAM_DECIDED,
  NOTIFICATION_TYPES.GRADUATION_PLAN_DECIDED, NOTIFICATION_TYPES.MANDATORY_REMOVAL_DECIDED,
  NOTIFICATION_TYPES.EXTRA_HOURS_DECIDED, NOTIFICATION_TYPES.SWAP_COMPLETED,
];
const reminderFields = { classes: 'classRemindersSince', decisions: 'decisionRemindersSince', notifications: 'notificationAlertsSince' };
const reminderLabels = { classes: 'Class reminders', decisions: 'Request decision reminders', notifications: 'Notification alerts' };
const studentReminders = ['classes', 'decisions'];

export function reminderCommand(text) {
  const phrase = text.toLowerCase().replace(/[?!.,]+$/, '');
  if (/^(?:my )?notification alert settings$/.test(phrase)) return { action: 'status', kinds: ['notifications'] };
  if (/^(?:turn on|enable) (?:whatsapp )?notification alerts$/.test(phrase)) return { action: 'on', kinds: ['notifications'] };
  if (/^(?:turn off|stop|disable) (?:whatsapp )?notification alerts$/.test(phrase)) return { action: 'off', kinds: ['notifications'] };
  if (/^(?:my )?reminder settings$/.test(phrase)) return { action: 'status' };
  if (/^(?:remind me (?:30 minutes )?before (?:each )?class|(?:turn on|enable) class reminders)$/.test(phrase)) return { action: 'on', kinds: ['classes'] };
  if (/^(?:remind me when (?:a|my) request is decided|(?:turn on|enable) (?:request|decision) reminders)$/.test(phrase)) return { action: 'on', kinds: ['decisions'] };
  if (/^(?:turn on|enable) (?:all )?reminders$/.test(phrase)) return { action: 'on', kinds: studentReminders };
  if (/^(?:stop|(?:turn off|stop|disable) (?:all )?reminders)$/.test(phrase)) return { action: 'off', kinds: [...studentReminders, 'notifications'] };
  const kind = /^(?:turn off|stop|disable) (class|request|decision) reminders$/.exec(phrase)?.[1];
  return kind ? { action: 'off', kinds: [kind === 'class' ? 'classes' : 'decisions'] } : null;
}

function inboundTimestamp(message, now) {
  if (!/^\d+$/.test(String(message.timestamp ?? ''))) return null;
  const receivedAt = new Date(Number(message.timestamp) * 1000);
  return Number.isFinite(receivedAt.getTime()) && receivedAt <= now ? receivedAt : null;
}

function incomingDelivery(message, now) {
  const receivedAt = inboundTimestamp(message, now);
  if (!receivedAt || now - receivedAt >= WINDOW) return null;
  return {
    lastInboundAt: receivedAt,
    reminderRecipient: message.from || message.from_user_id,
    reminderRecipientType: message.from ? 'to' : 'recipient',
  };
}

export async function recordReminderWindow(message, now) {
  const delivery = incomingDelivery(message, now);
  if (!delivery) return;
  const senderId = message.from_user_id ? `user:${message.from_user_id}` : `phone:${message.from}`;
  await WhatsAppConnection.updateOne({
    senderId, linkedAt: { $lte: new Date(delivery.lastInboundAt.getTime() + 999) },
    $or: Object.values(reminderFields).map((field) => ({ [field]: { $exists: true } })),
    $and: [{ $or: [{ lastInboundAt: { $lte: delivery.lastInboundAt } }, { lastInboundAt: { $exists: false } }] }],
  }, { $set: delivery });
}

const connectionScope = (connection) => ({ _id: connection._id, senderId: connection.senderId, linkedAt: connection.linkedAt });

export async function updateReminderPreferences(connection, { action, kinds }, message, now) {
  const scope = connectionScope(connection);
  if (action === 'status') {
    return (kinds ?? Object.keys(reminderFields)).map((kind) => (
      `${reminderLabels[kind]}: ${connection[reminderFields[kind]] ? 'on' : 'off'}.`
    )).join(' ');
  }
  const commandAt = inboundTimestamp(message, now) ?? now;
  for (const kind of kinds) {
    const field = reminderFields[kind];
    const changedAt = field.replace('Since', 'ChangedAt');
    // Webhook retries can arrive after a more recent preference change.
    const newerCommand = { ...scope, $or: [{ [changedAt]: { $lt: commandAt } }, { [changedAt]: { $exists: false } }] };
    const update = action === 'off'
      ? { $set: { [changedAt]: commandAt }, $unset: { [field]: 1 } }
      : [{ $set: { [changedAt]: commandAt, [field]: { $ifNull: [`$${field}`, now] } } }];
    await WhatsAppConnection.updateOne(newerCommand, update, { updatePipeline: action === 'on' });
  }
  if (action === 'off') return kinds.length > 1 ? 'All WhatsApp reminders are off.' : `${reminderLabels[kinds[0]]} are off.`;

  await recordReminderWindow(message, now);
  if (kinds.includes('notifications')) {
    return 'Notification alerts are on. I’ll send new Compass notifications while your WhatsApp chat window is open. Send “Stop notification alerts” to turn them off.';
  }
  const labels = kinds.map((kind) => kind === 'classes' ? 'class reminders 30 minutes before class' : 'request decision reminders');
  return `I’ll send ${labels.join(' and ')} while your WhatsApp chat window is open. Send “Stop reminders” to turn them off.`;
}

function windowOpen(connection, now) {
  return connection.lastInboundAt instanceof Date && now - connection.lastInboundAt >= 0 && now - connection.lastInboundAt < WINDOW;
}

async function sendOnce(connection, kind, id, text, now, send, clock, ledgerKind = kind) {
  const scope = { ...connectionScope(connection), [reminderFields[kind]]: connection[reminderFields[kind]] };
  if (!windowOpen(connection, clock())) return;
  const key = `${connection._id}:${ledgerKind}:${id}`;
  try {
    await WhatsAppReminder.create({ _id: key, expiresAt: new Date(now.getTime() + 8 * WINDOW) });
  } catch (error) {
    if (error.code === 11000) return;
    throw error;
  }

  const [current, user] = await Promise.all([
    WhatsAppConnection.findOne(scope).lean(),
    User.exists({ _id: connection._id, accountStatus: ACCOUNT_STATUS.ACTIVE, ...(kind === 'notifications' ? {} : { role: ROLES.STUDENT }) }),
  ]);
  if (!user || !current?.reminderRecipient || !current.reminderRecipientType || !windowOpen(current, clock())) {
    await WhatsAppReminder.deleteOne({ _id: key });
    return;
  }

  // Retry explicit 429 rejections. A timeout may have reached WhatsApp and retrying could send twice.
  const status = await send({ [current.reminderRecipientType]: current.reminderRecipient }, text);
  if (status === 429) await WhatsAppReminder.deleteOne({ _id: key });
  if (status < 200 || status >= 300) console.error(`WhatsApp reminder delivery rejected (HTTP ${status}).`);
}

export async function deliverWhatsAppNotificationAlerts({ clock = () => new Date(), send = sendWhatsAppText } = {}) {
  const now = clock();
  const connections = WhatsAppConnection.find({
    lastInboundAt: { $gt: new Date(now - WINDOW), $lte: now }, notificationAlertsSince: { $exists: true },
  }).lean().cursor();
  for await (const connection of connections) {
    if (!windowOpen(connection, now)) continue;
    try {
      // Each notification source writes to the same collection, including insertions in transactions.
      const after = new Date(Math.max(+connection.notificationAlertsSince, now - ALERT_LOOKBACK));
      const notices = Notification.find({ recipient: connection._id, createdAt: { $gte: after, $lte: now } })
        .sort({ createdAt: 1, _id: 1 }).select('title message type').lean().cursor();
      for await (const notice of notices) {
        const text = [notice.title, notice.message === notice.title ? '' : notice.message].filter(Boolean).join('\n');
        // Decision reminders already use this key, so each occurrence reaches WhatsApp once across both jobs.
        const ledgerKind = DECISION_NOTICES.includes(notice.type) ? 'decisions' : 'notifications';
        await sendOnce(connection, 'notifications', notice._id, text, now, send, clock, ledgerKind);
      }
    } catch (error) {
      console.error(`Could not deliver WhatsApp notification alerts (${error.name}).`);
    }
  }
}

async function dueClassReminders(connection, now, classesForDay) {
  if (!connection.classRemindersSince) return [];
  try {
    const { schedule, term } = await loadProcessedSchedule(connection._id);
    const classes = [...classesForDay(schedule, term, 0, now), ...classesForDay(schedule, term, 1, now)];
    return classes.filter(({ start }) => start > now && start - now <= LEAD && start >= connection.classRemindersSince);
  } catch (error) {
    if (error.status === 404 || error.status === 409) return [];
    throw error;
  }
}

export async function deliverWhatsAppReminders(classesForDay, { clock = () => new Date(), send = sendWhatsAppText } = {}) {
  const now = clock();
  const connections = WhatsAppConnection.find({ lastInboundAt: { $gt: new Date(now - WINDOW), $lte: now }, $or: [
    { classRemindersSince: { $exists: true } }, { decisionRemindersSince: { $exists: true } },
  ] }).lean().cursor();
  for await (const connection of connections) {
    try {
      const user = await User.exists({ _id: connection._id, accountStatus: ACCOUNT_STATUS.ACTIVE, role: ROLES.STUDENT });
      if (!user) continue;
      const classes = await dueClassReminders(connection, now, classesForDay);
      for (const { start, summary, room, timeZone, meetingId } of classes) {
        if (start <= clock()) continue;
        const time = new Intl.DateTimeFormat('en-GB', { timeZone, hour: 'numeric', minute: '2-digit', hour12: true }).format(start);
        await sendOnce(connection, 'classes', `${meetingId ?? summary}:${start.toISOString()}`,
          `Heads up: ${summary} starts at ${time}${room ? ` in ${room}` : ''}.`, now, send, clock);
      }
      if (!connection.decisionRemindersSince) continue;
      const after = new Date(Math.max(connection.decisionRemindersSince.getTime(), now.getTime() - WINDOW));
      const notices = Notification.find({ recipient: connection._id, createdAt: { $gte: after, $lte: now }, type: { $in: DECISION_NOTICES } })
        .select('title').lean().cursor();
      for await (const notice of notices) {
        await sendOnce(connection, 'decisions', notice._id, `Compass update: ${notice.title}.`, now, send, clock);
      }
    } catch (error) {
      console.error(`Could not process WhatsApp reminders (${error.name}).`);
    }
  }
}

export function startWhatsAppReminderJobs(classesForDay) {
  if (!process.env.WHATSAPP_PHONE_NUMBER_ID || !process.env.WHATSAPP_ACCESS_TOKEN) return;
  startJob(() => deliverWhatsAppReminders(classesForDay), MINUTE);
  startJob(deliverWhatsAppNotificationAlerts, ALERT_INTERVAL);
}

function startJob(deliver, interval) {
  let running = false;
  async function tick() {
    if (running) return;
    running = true;
    try {
      await WhatsAppReminder.init();
      await deliver();
    } catch (error) {
      console.error(`Could not run WhatsApp reminder jobs (${error.name}).`);
    } finally {
      running = false;
    }
  }
  void tick();
  setInterval(tick, interval).unref();
}
