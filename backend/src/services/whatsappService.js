import { createHash, randomBytes } from 'node:crypto';
import { ROLES } from '../constants/index.js';
import { User, WhatsAppConnection } from '../models/index.js';
import httpError from '../utils/httpError.js';
import { buildEvents, loadProcessedSchedule, ymdIn, zonedToUtc } from './calendarService.js';

const LINK_DURATION = 10 * 60 * 1000;
const WEEK = 7 * 24 * 60 * 60 * 1000;
const LINKED_REPLY = 'Connected to Compass. Send a message to try the chat.';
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
  if (!url) return { available: false, connected: false };

  const connection = await WhatsAppConnection.findById(userId).select('linkedAt').lean();
  return { available: true, connected: Boolean(connection?.linkedAt), chatUrl: url };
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

async function finishConnection(code, senderId, messageId) {
  const filter = { codeHash: hashCode(code), expiresAt: { $gt: new Date() } };
  try {
    const connection = await WhatsAppConnection.findOneAndUpdate(filter, {
      $set: { senderId, linkedAt: new Date(), linkMessageId: messageId },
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

export function nextClass(schedule, term, now = new Date()) {
  const timeZone = term.timezone || 'Africa/Cairo';
  const today = Date.parse(`${ymdIn(now, timeZone)}T00:00:00Z`);
  const lastDay = ymdIn(term.teachingEnd, timeZone);
  let next = null;

  for (const { body } of buildEvents(schedule, term)) {
    const [firstDay, time] = body.start.dateTime.split('T');
    const first = Date.parse(`${firstDay}T00:00:00Z`);
    let day = first + Math.max(0, Math.floor((today - first) / WEEK)) * WEEK;
    let date = new Date(day).toISOString().slice(0, 10);
    let start = zonedToUtc(date, time, timeZone);
    if (start < now) {
      day += WEEK;
      date = new Date(day).toISOString().slice(0, 10);
      start = zonedToUtc(date, time, timeZone);
    }
    if (date > lastDay || (next && start >= next.start)) continue;
    next = { start, summary: body.summary, room: body.location, timeZone };
  }

  return next;
}

async function nextClassReply(studentId) {
  let data;
  try {
    data = await loadProcessedSchedule(studentId);
  } catch (error) {
    if (error.status !== 404 && error.status !== 409) throw error;
    return 'You don’t have a processed timetable for the active term yet.';
  }

  const next = nextClass(data.schedule, data.term);
  if (!next) return 'There are no more upcoming classes in your active term.';

  const when = new Intl.DateTimeFormat('en-GB', {
    timeZone: next.timeZone, weekday: 'long', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true,
  }).format(next.start);
  return `Your next class is ${next.summary} on ${when}${next.room ? ` in ${next.room}` : ''}.`;
}

export async function replyToWhatsApp(message) {
  const text = message.text.body.trim();
  const senderId = message.from_user_id ? `user:${message.from_user_id}` : `phone:${message.from}`;
  const code = /^connect\s+compass\s+([a-f0-9]{24})$/i.exec(text);
  if (code) return finishConnection(code[1].toUpperCase(), senderId, message.id);
  if (/^connect\s+compass\b/i.test(text)) return LINK_REQUIRED;

  if (!/\bnext\s+(class|lesson)\b/i.test(text)) {
    return `You send: ${message.text.body}`;
  }

  const connection = await WhatsAppConnection.findOne({ senderId }).lean();
  if (!connection) return LINK_REQUIRED;

  const user = await User.findById(connection._id).select('accountStatus role');
  if (!user?.isActive) return LINK_REQUIRED;
  if (user.role !== ROLES.STUDENT) return 'The next-class lookup is available for student accounts. Send “Hello” to try the chat.';
  return nextClassReply(user._id);
}
