import { createHash, randomBytes } from 'node:crypto';
import { ROLES, SCHEDULE_STATES } from '../constants/index.js';
import { AcademicTerm, Schedule, User, WhatsAppConnection } from '../models/index.js';
import httpError from '../utils/httpError.js';
import { buildEvents, ymdIn, zonedToUtc } from './calendarService.js';
import { chatWithCompassTools } from './whatsappChat.js';
import { briefingItems, CAMPUS_ZONE, lookupCompassSummary, recentChanges, recentNotifications } from './whatsappData.js';
import { reminderCommand, updateReminderPreferences } from './whatsappReminders.js';

import { activeTermFor } from './scheduleService.js';
import { studentScheduleVisibility } from './studentScheduleVisibility.js';

const LINK_DURATION = 10 * 60 * 1000;
const DAY = 24 * 60 * 60 * 1000;
const WEEK = 7 * DAY;
const UPCOMING_DAYS = 7;
const CHAT_WINDOW = 15 * 60 * 1000;
const conversations = new Map();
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
  for (const [sender, entry] of conversations) {
    if (entry.userId === String(userId)) clearConversation(sender);
  }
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
  const timeZone = term.timezone || CAMPUS_ZONE;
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

export function upcomingClasses(schedule, term, now = new Date()) {
  const timeZone = term.timezone || CAMPUS_ZONE;
  const today = Date.parse(`${ymdIn(now, timeZone)}T00:00:00Z`);
  const lastDay = ymdIn(term.teachingEnd, timeZone);
  const events = buildEvents(schedule, term);
  return Array.from({ length: UPCOMING_DAYS }, (_, index) => dayOccurrences(events, today + index * DAY, lastDay, timeZone))
    .flat().filter(({ start }) => start >= now).slice(0, 3);
}

async function timetable(user, { view, date, detail }, now) {
  const termId = await activeTermFor(user).catch((error) => {
    if (error.status === 404) return null;
    throw error;
  });
  if (!termId) return { status: 'no_active_term' };
  const [term, schedule] = await Promise.all([
    AcademicTerm.findById(termId).lean(),
    Schedule.findOne({ student: user._id, term: termId, ...studentScheduleVisibility(user) })
      .sort({ processedAt: -1, readyForReviewAt: -1 })
      .populate('items.course', 'name')
      .populate('items.sections.lecture items.sections.tutorial items.sections.lab', 'type groupNumber label meetings'),
  ]);
  if (!schedule || !term) return { status: 'no_visible_schedule' };
  const timeZone = term.timezone || CAMPUS_ZONE;
  const today = ymdIn(now, timeZone);
  let classes;
  let selectedDate;
  if (['day', 'today', 'tomorrow'].includes(view)) {
    const offset = view === 'day' ? (Date.parse(date) - Date.parse(today)) / DAY : Number(view === 'tomorrow');
    selectedDate = new Date(Date.parse(today) + offset * DAY).toISOString().slice(0, 10);
    classes = classesForDay(schedule, term, offset, now);
  } else if (view === 'upcoming') {
    classes = upcomingClasses(schedule, term, now);
  } else {
    const next = nextClass(schedule, term, now);
    classes = next ? [next] : [];
  }
  const clock = new Intl.DateTimeFormat('en-GB', { timeZone, hour: 'numeric', minute: '2-digit', hour12: true });
  return {
    scheduleStatus: schedule.state, provisional: schedule.state === SCHEDULE_STATES.READY_FOR_REVIEW, timeZone,
    ...(selectedDate && { date: selectedDate }),
    classes: classes.slice(0, 24).map(({ start, summary, room }) => ({
      subject: summary,
      ...(detail !== 'room' && { date: ymdIn(start, timeZone), time: clock.format(start) }),
      ...(detail !== 'time' && { room: room || null }),
    })),
  };
}

async function linkedAccount(senderId) {
  const connection = await WhatsAppConnection.findOne({ senderId }).lean();
  if (!connection) return null;
  const user = await User.findById(connection._id).select('accountStatus role studentType workflow.term');
  return user?.isActive ? { user, connection } : null;
}

function linkKey(account) {
  if (!account) return 'unlinked';
  const { user, connection } = account;
  return `${connection._id}:${connection.linkMessageId ?? connection.linkedAt ?? ''}:${user.role}:${user.studentType ?? ''}`;
}

function clearConversation(senderId) {
  clearTimeout(conversations.get(senderId)?.timer);
  conversations.delete(senderId);
}

function rememberExchange(senderId, account, userText, assistantText, lastLookup, now) {
  const key = linkKey(account);
  const entry = conversations.get(senderId);
  const exchanges = entry?.key === key && now - entry.at < CHAT_WINDOW ? entry.exchanges : [];
  clearConversation(senderId);
  const timer = setTimeout(() => clearConversation(senderId), CHAT_WINDOW);
  timer.unref();
  conversations.set(senderId, { key, userId: account && String(account.user._id), at: now, timer, lastLookup,
    exchanges: [...exchanges, [{ role: 'user', content: userText.slice(0, 1000).toWellFormed() },
      { role: 'assistant', content: assistantText.slice(0, 1000).toWellFormed() }]].slice(-4) });
  if (conversations.size > 500) clearConversation(conversations.keys().next().value);
}

function serviceNotice() {
  return process.env.WHATSAPP_CHAT_UNAVAILABLE_MESSAGE?.trim() || 'Compass chat is temporarily unavailable.';
}

export async function replyToWhatsApp(message, now = new Date(), onDelivered = () => {}) {
  const text = message.text.body.trim().slice(0, 3000).toWellFormed();
  const senderId = message.from_user_id ? `user:${message.from_user_id}` : `phone:${message.from}`;
  const code = /^connect\s+compass\s+([a-f0-9]{24})$/i.exec(text);
  if (code) {
    clearConversation(senderId);
    return finishConnection(code[1].toUpperCase(), senderId, message.id);
  }
  if (/^connect\s+compass\b/i.test(text)) return LINK_REQUIRED;

  const account = await linkedAccount(senderId);
  const reminders = reminderCommand(text);
  if (reminders) {
    if (!account) return LINK_REQUIRED;
    if (account.user.role !== ROLES.STUDENT) return 'Reminders are available for linked student accounts.';
    return updateReminderPreferences(account.connection, reminders, message, now);
  }

  const key = linkKey(account);
  const previous = conversations.get(senderId);
  if (previous && (previous.key !== key || now - previous.at >= CHAT_WINDOW)) clearConversation(senderId);
  const conversation = conversations.get(senderId);
  const history = conversation?.exchanges.flat();
  let checkedChanges = false;
  let accessedRecords = false;
  let lastLookup;
  const runTool = async (name, args) => {
    const linked = await linkedAccount(senderId);
    if (!linked || linkKey(linked) !== key) return { status: 'account_unavailable' };
    const { user, connection } = linked;
    accessedRecords = true;
    lastLookup = name;
    try {
      if (name === 'get_recent_changes') {
        const changes = await recentChanges(user, connection, now);
        checkedChanges = true;
        return changes;
      }
      if (name === 'get_timetable') return await timetable(user, args, now);
      if (name === 'get_recap') {
        const [nextClass, notifications, daily] = await Promise.all([
          user.role === ROLES.STUDENT ? timetable(user, { view: 'next' }, now) : null,
          recentNotifications(user, { titlesOnly: true }),
          args.daily ? briefingItems(user, now) : null,
        ]);
        return { nextClass, ...notifications, daily };
      }
      return await lookupCompassSummary(name, args, user, now);
    } catch {
      console.error('Compass WhatsApp lookup failed:', name);
      return { status: 'lookup_unavailable' };
    }
  };
  const answer = await chatWithCompassTools(text, { now, role: account?.user.role, history, lastLookup: conversation?.lastLookup, runTool });
  if (!answer) return serviceNotice();

  if ((accessedRecords || (account && history?.length)) && linkKey(await linkedAccount(senderId)) !== key) {
    clearConversation(senderId);
    return serviceNotice();
  }
  onDelivered(async () => {
    // The link can change while WhatsApp accepts the reply.
    if (linkKey(await linkedAccount(senderId)) !== key) return;
    rememberExchange(senderId, account, text, answer, lastLookup, now);
    if (checkedChanges) {
      await WhatsAppConnection.updateOne({ _id: account.user._id, senderId, linkedAt: account.connection.linkedAt }, {
        $max: { changesCheckedAt: now },
      });
    }
  });
  return answer;
}
