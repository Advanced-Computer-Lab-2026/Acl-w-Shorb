import { createHash, randomBytes } from 'node:crypto';
import { ROLES } from '../constants/index.js';
import { User, WhatsAppConnection } from '../models/index.js';
import httpError from '../utils/httpError.js';
import { buildEvents, ymdIn, zonedToUtc } from './calendarService.js';
import { incomingDelivery, reminderCommand, updateReminderPreferences } from './whatsappReminders.js';
import { chatReply } from './whatsappAssistant.js';

const LINK_DURATION = 10 * 60 * 1000;
const DAY = 24 * 60 * 60 * 1000;
const WEEK = 7 * DAY;
const CAMPUS_ZONE = 'Africa/Cairo';
const LINKED_REPLY = 'Connected to Compass.';
const LINK_REQUIRED = 'Open the WhatsApp page in Compass and choose Connect WhatsApp to link your account.';
const hashCode = (code) => createHash('sha256').update(code).digest('hex');

function chatUrl() {
  const number = process.env.WHATSAPP_PHONE_NUMBER?.replace(/\D/g, '');
  if (!number || !process.env.WHATSAPP_ACCESS_TOKEN || !process.env.WHATSAPP_PHONE_NUMBER_ID
    || !process.env.WHATSAPP_APP_SECRET || !process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN) return null;
  return `https://wa.me/${number}`;
}

export async function connectionStatus(userId) {
  const url = chatUrl();
  const connection = await WhatsAppConnection.findById(userId).select('linkedAt').lean();
  return { available: Boolean(url), connected: Boolean(connection?.linkedAt), ...(url && { chatUrl: url }) };
}

export async function startConnection(userId) {
  const url = chatUrl();
  if (!url) throw httpError(503, 'WhatsApp is unavailable right now.');

  // Create the unique sender index before issuing codes, including on a fresh database.
  await WhatsAppConnection.init();
  const code = randomBytes(12).toString('hex').toUpperCase();
  const expiresAt = new Date(Date.now() + LINK_DURATION);
  try {
    await WhatsAppConnection.updateOne({ _id: userId, linkedAt: { $exists: false } }, {
      $set: { codeHash: hashCode(code), expiresAt },
    }, { upsert: true });
  } catch (error) {
    if (error.code !== 11000) throw error;
    throw httpError(409, 'A WhatsApp connection already exists or is being started. Refresh and try again.');
  }

  return { url: `${url}?${new URLSearchParams({ text: `Connect Compass ${code}` })}`, expiresAt };
}

export async function disconnectWhatsApp(userId) {
  await WhatsAppConnection.deleteOne({ _id: userId });
}

async function finishConnection(code, senderId, message) {
  const now = new Date();
  const { id: messageId } = message;
  const filter = { codeHash: hashCode(code), expiresAt: { $gt: now } };
  try {
    const connection = await WhatsAppConnection.findOneAndUpdate(filter, {
      $set: { senderId, linkedAt: now, linkMessageId: messageId, ...incomingDelivery(message, now) },
      $unset: { codeHash: 1, expiresAt: 1 },
    });
    if (connection) return LINKED_REPLY;
  } catch (error) {
    if (error.code !== 11000) throw error;
    return 'This WhatsApp account is already linked to Compass. Disconnect it from the original Compass account first.';
  }

  // Meta can retry the same event if the confirmation reply fails after the link was saved.
  if (messageId && await WhatsAppConnection.exists({ senderId, linkMessageId: messageId })) return LINKED_REPLY;
  return 'That connection code has expired or was already used. Start again from the WhatsApp page in Compass.';
}

export function classesForDay(schedule, term, dayOffset, now = new Date()) {
  const timeZone = term.timezone || CAMPUS_ZONE;
  const day = Date.parse(`${ymdIn(now, timeZone)}T00:00:00Z`) + dayOffset * DAY;
  return dayOccurrences(buildEvents(schedule, term), day, ymdIn(term.teachingEnd, timeZone), timeZone);
}

function dayOccurrences(events, day, lastDay, timeZone) {
  const date = new Date(day).toISOString().slice(0, 10);
  if (date > lastDay) return [];
  return events.flatMap(({ body, meeting }) => {
    const [firstDay, time] = body.start.dateTime.split('T');
    const elapsed = day - Date.parse(`${firstDay}T00:00:00Z`);
    if (elapsed < 0 || elapsed % WEEK !== 0) return [];
    return [{ start: zonedToUtc(date, time, timeZone), summary: body.summary, room: body.location, timeZone, meetingId: meeting }];
  }).sort((a, b) => a.start - b.start);
}

async function linkedAccount(senderId) {
  const connection = await WhatsAppConnection.findOne({ senderId }).lean();
  if (!connection) return null;
  const user = await User.findById(connection._id).select('accountStatus role whatsappSettings.reminders.nextClass');
  return user?.isActive ? { user, connection } : null;
}

export async function replyToWhatsApp(message, now = new Date()) {
  const text = message.text.body.trim().slice(0, 3000).toWellFormed();
  const senderId = message.from_user_id ? `user:${message.from_user_id}` : `phone:${message.from}`;
  const code = /^connect\s+compass\s+([a-f0-9]{24})$/i.exec(text);
  if (code) return finishConnection(code[1].toUpperCase(), senderId, message);
  if (/^connect\s+compass\b/i.test(text)) return LINK_REQUIRED;

  let reminders = reminderCommand(text);
  if (!reminders) return chatReply(senderId, now, text, now);
  if (reminders.action === 'off' && reminders.kinds.length > 1) reminders.all = true;

  const account = await linkedAccount(senderId);
  if (!account || account.connection.linkedAt > now) return LINK_REQUIRED;
  if (account.user.role !== ROLES.STUDENT) {
    if (!reminders.kinds) reminders = { ...reminders, kinds: ['notifications'] };
    if (reminders.action === 'off' && reminders.kinds.includes('notifications')) reminders = { ...reminders, kinds: ['notifications'] };
    if (reminders.kinds.some((kind) => kind !== 'notifications')) return 'Class and request reminders are available for linked student accounts.';
  }
  return updateReminderPreferences(account.connection, reminders, message, now, account.user);
}
