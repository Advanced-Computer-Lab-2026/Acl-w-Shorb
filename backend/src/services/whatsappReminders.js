import { ACCOUNT_STATUS, NOTIFICATION_TYPES, ROLES, STUDENT_TYPES } from '../constants/index.js';
import { Notification, User, WhatsAppConnection, WhatsAppReminder } from '../models/index.js';
import { loadProcessedSchedule } from './calendarService.js';
import { outboundTemplate, sendWhatsAppText } from './whatsappDelivery.js';
import { roleReminderEvents } from './whatsappRoleReminders.js';
import { reminderOptions } from './whatsappSettings.js';
import { studentScheduleVisibility } from './studentScheduleVisibility.js';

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

export function incomingDelivery(message, now) {
  const receivedAt = inboundTimestamp(message, now);
  if (!receivedAt || now - receivedAt >= WINDOW || !message.from && !message.from_user_id) return null;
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
    $or: [{ lastInboundAt: { $lte: delivery.lastInboundAt } }, { lastInboundAt: { $exists: false } }],
  }, { $set: delivery });
}

const connectionScope = (connection) => ({ _id: connection._id, senderId: connection.senderId, linkedAt: connection.linkedAt });

const alertsEnabled = connection => Boolean(connection.notificationAlertsSince || !connection.notificationAlertsChangedAt);
const savedOption = (user, key) => user.whatsappSettings?.reminders?.[key] ?? user.whatsappSettings?.reminders?.get?.(key);
const classEnabled = (user, connection) => savedOption(user, 'nextClass') ?? Boolean(connection.classRemindersSince);

export async function updateReminderPreferences(connection, { action, kinds, all }, message, now, user) {
  const scope = connectionScope(connection);
  if (action === 'status') {
    return (kinds ?? Object.keys(reminderFields)).map((kind) => (
      `${reminderLabels[kind]}: ${(kind === 'notifications' ? alertsEnabled(connection)
        : kind === 'classes' ? classEnabled(user, connection) : connection[reminderFields[kind]]) ? 'on' : 'off'}.`
    )).join(' ');
  }
  const commandAt = inboundTimestamp(message, now) ?? now;
  const changed = new Set();
  for (const kind of kinds) {
    const field = reminderFields[kind];
    const changedAt = field.replace('Since', 'ChangedAt');
    // Webhook retries can arrive after a more recent preference change.
    const newerCommand = { ...scope, $or: [{ [changedAt]: { $lt: commandAt } }, { [changedAt]: { $exists: false } }] };
    const update = action === 'off'
      ? { $set: { [changedAt]: commandAt }, $unset: { [field]: 1 } }
      : [{ $set: { [changedAt]: commandAt, [field]: { $ifNull: [`$${field}`, now] } } }];
    const { matchedCount } = await WhatsAppConnection.updateOne(newerCommand, update, { updatePipeline: action === 'on' });
    if (matchedCount) changed.add(kind);
  }
  const options = all && changed.size ? reminderOptions(user).map(option => option.id)
    : changed.has('classes') ? ['nextClass'] : [];
  if (options.length) {
    const fields = Object.fromEntries(options.map(key => [`whatsappSettings.reminders.${key}`, action === 'on']));
    await User.updateOne({ _id: user._id, role: user.role, accountStatus: ACCOUNT_STATUS.ACTIVE }, { $set: fields });
  }
  if (action === 'off') return all ? 'All WhatsApp reminders are off.' : `${reminderLabels[kinds[0]]} are off.`;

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

function destinationFor(connection) {
  if (connection.reminderRecipient && connection.reminderRecipientType) {
    return { [connection.reminderRecipientType]: connection.reminderRecipient };
  }
  const [kind, id] = (connection.senderId || '').split(':');
  if (kind === 'phone' && /^\d+$/.test(id)) return { to: id };
  if (kind === 'user' && id) return { recipient: id };
  return null;
}

function eligibleConnections(now, template) {
  return WhatsAppConnection.find({
    linkedAt: { $lte: now }, senderId: { $exists: true },
    ...(!template && { lastInboundAt: { $gt: new Date(now - WINDOW), $lte: now } }),
  }).lean().cursor();
}

async function sendOnce(connection, event, { now, send, clock, template }) {
  const { kind, id, text, ledgerKind = kind, accountScope = {}, keep, validate, expiresAt } = event;
  if (!template && !windowOpen(connection, clock())) return;
  const scope = connectionScope(connection);
  const field = reminderFields[kind];
  if (field && connection[field]) scope[field] = connection[field];
  const key = `${connection._id}:${ledgerKind}:${id}`;
  try {
    await WhatsAppReminder.create({ _id: key, ...(!keep && { expiresAt: new Date(now.getTime() + 8 * WINDOW) }) });
  } catch (error) {
    if (error.code === 11000) return;
    throw error;
  }

  let destination, mode;
  try {
    const [current, user] = await Promise.all([
      WhatsAppConnection.findOne(scope).lean(),
      User.exists({ _id: connection._id, accountStatus: ACCOUNT_STATUS.ACTIVE, ...accountScope }),
    ]);
    if (user && current && (kind !== 'notifications' || alertsEnabled(current))) {
      mode = windowOpen(current, clock()) ? null : template;
      if (mode || windowOpen(current, clock())) destination = destinationFor(current);
    }
    if (destination && validate && !await validate()) destination = null;
  } catch (error) {
    await WhatsAppReminder.deleteOne({ _id: key });
    throw error;
  }
  if (!destination || expiresAt && expiresAt <= clock()) {
    await WhatsAppReminder.deleteOne({ _id: key });
    return;
  }

  // Retry explicit 429 rejections. A timeout may have reached WhatsApp and retrying could send twice.
  const status = mode ? await send(destination, text, mode) : await send(destination, text);
  if (status === 429) await WhatsAppReminder.deleteOne({ _id: key });
  if (status < 200 || status >= 300) console.error(`WhatsApp reminder delivery rejected (HTTP ${status}).`);
}

export async function deliverWhatsAppNotificationAlerts({
  clock = () => new Date(), send = sendWhatsAppText, template = outboundTemplate(),
} = {}) {
  const now = clock();
  for await (const connection of eligibleConnections(now, template)) {
    if (!alertsEnabled(connection) || !template && !windowOpen(connection, now)) continue;
    try {
      // Each notification source writes to the same collection, including insertions in transactions.
      const after = new Date(Math.max(+connection.linkedAt, +(connection.notificationAlertsSince ?? 0), now - ALERT_LOOKBACK));
      const notices = Notification.find({ recipient: connection._id, createdAt: { $gte: after, $lte: now } })
        .sort({ createdAt: 1, _id: 1 }).select('title message type').lean().cursor();
      for await (const notice of notices) {
        const text = [notice.title, notice.message === notice.title ? '' : notice.message].filter(Boolean).join('\n');
        // Decision reminders already use this key, so each occurrence reaches WhatsApp once across both jobs.
        const ledgerKind = DECISION_NOTICES.includes(notice.type) ? 'decisions' : 'notifications';
        await sendOnce(connection, { kind: 'notifications', id: notice._id, text, ledgerKind }, { now, send, clock, template });
      }
    } catch (error) {
      console.error(`Could not deliver WhatsApp notification alerts (${error.name}).`);
    }
  }
}

async function dueClassReminders(user, now, classesForDay) {
  try {
    const { schedule, term } = await loadProcessedSchedule(user._id, { kind: studentScheduleVisibility(user).kind });
    const classes = [...classesForDay(schedule, term, 0, now), ...classesForDay(schedule, term, 1, now)];
    return classes.filter(({ start }) => start > now && start - now <= LEAD);
  } catch (error) {
    if (error.status === 404 || error.status === 409) return [];
    throw error;
  }
}

export async function deliverWhatsAppReminders(classesForDay, {
  clock = () => new Date(), send = sendWhatsAppText, template = outboundTemplate(),
} = {}) {
  const now = clock();
  const delivery = { now, send, clock, template };
  for await (const connection of eligibleConnections(now, template)) {
    if (!template && !windowOpen(connection, now)) continue;
    try {
      const user = await User.findOne({ _id: connection._id, accountStatus: ACCOUNT_STATUS.ACTIVE })
        .select('role studentType workflow.term whatsappSettings.reminders').lean();
      if (!user) continue;
      if (user.role === ROLES.STUDENT && !Object.values(STUDENT_TYPES).includes(user.studentType)) continue;
      const roleScope = { role: user.role, ...(user.role === ROLES.STUDENT && { studentType: user.studentType }) };
      for (const { id } of reminderOptions(user)) {
        if (id === 'nextClass' ? !classEnabled(user, connection) : savedOption(user, id) !== true) continue;
        const path = `whatsappSettings.reminders.${id}`;
        const accountScope = { ...roleScope, [path]: savedOption(user, id) === undefined ? { $exists: false } : true };
        if (id === 'nextClass') {
          for (const { start, summary, room, timeZone, meetingId } of await dueClassReminders(user, now, classesForDay)) {
            const time = new Intl.DateTimeFormat('en-GB', { timeZone, hour: 'numeric', minute: '2-digit', hour12: true }).format(start);
            await sendOnce(connection, { kind: 'classes', id: `${meetingId ?? summary}:${start.toISOString()}`, accountScope,
              expiresAt: start, text: `Heads up: ${summary} starts at ${time}${room ? ` in ${room}` : ''}.` }, delivery);
          }
        } else {
          for (const event of await roleReminderEvents(id, user, now)) {
            await sendOnce(connection, { ...event, kind: id, accountScope }, delivery);
          }
        }
      }
      // Full notification forwards already include request decisions.
      if (user.role !== ROLES.STUDENT || !connection.decisionRemindersSince || alertsEnabled(connection)) continue;
      const after = new Date(Math.max(connection.decisionRemindersSince.getTime(), now.getTime() - WINDOW));
      const notices = Notification.find({ recipient: connection._id, createdAt: { $gte: after, $lte: now }, type: { $in: DECISION_NOTICES } })
        .select('title').lean().cursor();
      for await (const notice of notices) {
        await sendOnce(connection, { kind: 'decisions', id: notice._id, accountScope: roleScope,
          text: `Compass update: ${notice.title}.` }, delivery);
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
