import { createHash, randomBytes } from 'node:crypto';
import { ROLES } from '../constants/index.js';
import { User, WhatsAppConnection } from '../models/index.js';
import httpError from '../utils/httpError.js';
import { buildEvents, loadProcessedSchedule, ymdIn, zonedToUtc } from './calendarService.js';
import { canRunCompassTool, chatWithCompassTools } from './whatsappChat.js';
import { briefingItems, CAMPUS_ZONE, campusClock, lookupCompassSummary, recentChanges } from './whatsappData.js';
import { reminderCommand, updateReminderPreferences } from './whatsappReminders.js';

const LINK_DURATION = 10 * 60 * 1000;
const DAY = 24 * 60 * 60 * 1000;
const WEEK = 7 * DAY;
const UPCOMING_DAYS = 7;
const FOLLOW_UP_WINDOW = 10 * 60 * 1000;
const recentTopics = new Map();
const TIMETABLE_TOOLS = new Set(['get_next_class', 'get_schedule', 'get_upcoming_classes']);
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

function classLines(classes, includeDate = false) {
  const time = new Intl.DateTimeFormat('en-GB', {
    timeZone: classes[0].timeZone, hour: 'numeric', minute: '2-digit', hour12: true,
    ...(includeDate && { weekday: 'short', month: 'short', day: 'numeric' }),
  });
  return classes.map(({ start, summary, room }) => `${time.format(start)} · ${summary}${room ? ` · ${room}` : ''}`);
}

async function timetableReply(studentId, name, args, now) {
  let data;
  try {
    data = await loadProcessedSchedule(studentId);
  } catch (error) {
    if (error.status !== 404 && error.status !== 409) throw error;
    return 'You don’t have a processed timetable for the active term yet.';
  }

  if (name === 'get_upcoming_classes') {
    const classes = upcomingClasses(data.schedule, data.term, now);
    if (!classes.length) return 'You have no upcoming classes in the next seven campus days.';
    return ['Your upcoming classes:', ...classLines(classes, true)].join('\n');
  }
  if (name === 'get_schedule') {
    const classes = classesForDay(data.schedule, data.term, args.day === 'tomorrow' ? 1 : 0, now);
    if (!classes.length) return `You have no scheduled classes ${args.day}.`;
    return [`Your schedule ${args.day}:`, ...classLines(classes)].join('\n');
  }

  const next = nextClass(data.schedule, data.term, now);
  if (!next) return 'You don’t have any more classes this term.';

  const timeZone = next.timeZone;
  const time = new Intl.DateTimeFormat('en-GB', { timeZone, hour: 'numeric', minute: '2-digit', hour12: true }).format(next.start);
  if (args.detail === 'room') return next.room ? `It’s in ${next.room}.` : 'Compass doesn’t show a room for that class yet.';
  const date = ymdIn(next.start, timeZone);
  const today = ymdIn(now, timeZone);
  const day = date === today ? 'today' : `on ${new Intl.DateTimeFormat('en-GB', {
    timeZone, weekday: 'long', month: 'short', day: 'numeric',
  }).format(next.start)}`;
  if (args.detail === 'time') return `It starts at ${time} ${day}.`;
  return `Your next class is ${next.summary}. It starts at ${time} ${day}${next.room ? ` in ${next.room}` : ''}.`;
}

function directCompassCall(text) {
  const prompt = text.replace(/[?!.]+$/, '').replace(/^please\s+|,?\s+please$/gi, '')
    .replace(/^(?:(?:can|could|would) you\s+)?(?:just\s+)?(?:who is|who['’]s|what is|what['’]s|show me|give me|tell me|say)\s+/i, '');
  if (/^what(?: (?:subjects|courses|classes))? (?:am i (?:currently )?(?:taking|enrolled in|registered for)|do i (?:have|take))(?: (?:this|for this) (?:semester|term))?$/i.test(prompt)
    || /^(?:(?:list|what are) )?(?:(?:my (?:current )?|current )(?:subjects|courses|classes)|(?:subjects|courses|classes) (?:this|for this) (?:semester|term))(?: (?:this|for this) (?:semester|term))?$/i.test(prompt)) {
    return { name: 'get_current_courses', args: {} };
  }
  if (/^(?:what should i know today|what do i need to know today|(?:my )?(?:daily|today['’]s) briefing)$/i.test(prompt)) return { name: 'get_daily_briefing', args: {} };
  if (/^(?:did anything change|what changed|has anything changed)(?: (?:since (?:my last check|last check|i last checked)|with my (?:schedule|requests)))?$/i.test(prompt)) return { name: 'get_recent_changes', args: {} };
  if (/^(?:what needs my attention|does anything need my attention|(?:is there )?anything (?:i (?:should|need to) deal with|that needs my attention))(?: today| right now)?$/i.test(prompt)) {
    return { name: 'get_staff_attention', studentTool: 'get_daily_briefing', args: {} };
  }
  if (/^(?:what should i review first|(?:the )?oldest pending work|my pending work)(?: today| right now)?$/i.test(prompt)) return { name: 'get_staff_attention', args: {} };
  if (/^my (?:academic )?advisor(?:['’]s (?:name(?: and email)?|email(?: address)?)| contact(?: details)?)?$/i.test(prompt)) {
    return { name: 'get_my_advisor', args: {} };
  }
  if (/^(?:my (?:Compass )?(?:profile(?: and advisor)?|student details)|what do you know about me)$/i.test(prompt)) {
    return { name: 'get_my_profile', args: { field: 'summary' } };
  }
  if (/^who am i$/i.test(prompt)) return { name: 'get_my_profile', args: { field: 'name' } };
  const profileField = /^my (name|(?:student )?id|(?:university )?email|major|faculty|(?:current )?semester|student type)$/i.exec(prompt);
  if (profileField) {
    const field = profileField[1].toLowerCase().replace(/^(?:university |current )/, '').replace(/^id$/, 'student id').replaceAll(' ', '_');
    return { name: 'get_my_profile', args: { field } };
  }
  const nextClassQuestion = prompt.replace(/^(?:when and where is|where and when is|when is|when['’]s|where is|where['’]s|when does|where does|where do i go for)\s+/i, '');
  if (/^(?:my )?next (?:class|lesson)(?: (?:start|take place))?(?:,? and (?:where (?:is it|do i go)|when (?:is it|does it start)|what room is it in))?$/i.test(nextClassQuestion)) {
    return { name: 'get_next_class', args: {} };
  }
  if (/^(?:can you tell me )?(?:(?:what are|what|show me|list) )?(?:(?:my|the) )?(?:upcoming|next few) classes(?: are)?[?!.]*$/i.test(text)) {
    return { name: 'get_upcoming_classes', args: {} };
  }
  const schedule = /^(?:my )?(?:(today|tomorrow)['’]s (?:schedule|timetable)|(?:schedule|timetable) (today|tomorrow))[?!.]*$/i.exec(text);
  const question = /^(?:do i have (?:any )?classes|what (?:classes )?do i have) (today|tomorrow)[?!.]*$/i.exec(text);
  const day = schedule?.[1] ?? schedule?.[2] ?? question?.[1];
  if (day) return { name: 'get_schedule', args: { day: day.toLowerCase() } };

  const request = /^(?:what happened to|what(?: is|['’]s) the status of|status of) my (?:latest )?(swap|slot[- ]change|exit[- ]exam) request[?!.]*$/i.exec(text);
  if (request) return { name: 'get_latest_request', args: { type: request[1].toLowerCase().replace(/[- ]/g, '_') } };
  if (/^(?:how many unread (?:Compass )?notifications do i have|(?:my )?unread notification count)[?!.]*$/i.test(text)) {
    return { name: 'get_unread_count', args: {} };
  }
  if (/^(?:list |what are )?(?:my |the )?(?:(?:last|latest|recent) (?:10 |ten )?)?(?:Compass )?notifications(?: (?:and|with) (?:their )?(?:read\/unread )?status(?:es)?)?(?: \(read or unread\))?$/i.test(prompt)) {
    return { name: 'get_recent_notifications', args: {} };
  }
  const dates = /^(?:what(?: are)? |list |are there |info about )?(?:any |my |the )?(?:upcoming |next )?(deadlines(?: (?:and|or) milestones)?|milestones(?: and deadlines)?|academic dates|academic calendar)(?: do i have)?$/i.exec(prompt);
  if (dates) {
    const requested = dates[1].toLowerCase();
    const kind = ['deadlines', 'milestones'].includes(requested) ? requested : 'all';
    return { name: 'get_upcoming_academic_dates', args: { kind } };
  }
  const deadline = /^(?:when (?:is|does) )?(?:the )?(?:next )?(advising|(?:schedule )?swap|(?:term )?installment)(?: (?:deadline|due date|close|end|due|is due))?$/i.exec(prompt);
  if (deadline) {
    const kind = deadline[1].toLowerCase().split(' ').at(-1);
    return { name: 'get_upcoming_academic_dates', args: { kind } };
  }
  if (/^(?:(?:show me|what are) )?(?:the )?current (?:academic )?term dates[?!.]*$/i.test(text)) return { name: 'get_current_term', args: {} };
  if (/^how many (?:students are assigned to me(?: and how many slot changes are pending)?|slot changes (?:are pending|need my attention))[?!.]*$/i.test(text)) {
    return { name: 'get_advisor_summary', args: {} };
  }
  if (/^(?:how many requests are waiting for the coordinator|what(?: is|['’]s) waiting for coordinator review)[?!.]*$/i.test(text)) {
    return { name: 'get_coordinator_queue', args: {} };
  }
  if (/^(?:how many (?:course )?offerings are (?:still )?drafts|(?:current[- ]term )?(?:course )?offering counts)[?!.]*$/i.test(text)) {
    return { name: 'get_offering_counts', args: {} };
  }
  if (/^(?:account (?:totals|counts)|how many (?:user )?accounts do we have)[?!.]*$/i.test(text)) return { name: 'get_account_counts', args: {} };
  return null;
}

async function linkedAccount(senderId) {
  const connection = await WhatsAppConnection.findOne({ senderId }).lean();
  if (!connection) return null;
  const user = await User.findById(connection._id).select('accountStatus role studentType workflow.term');
  return user?.isActive ? { user, connection } : null;
}

function linkKey(connection) {
  return `${connection._id}:${connection.linkMessageId ?? connection.linkedAt ?? ''}`;
}

function rememberTopic(senderId, connection, name, at) {
  recentTopics.delete(senderId);
  recentTopics.set(senderId, { name, at, link: linkKey(connection) });
  if (recentTopics.size > 500) recentTopics.delete(recentTopics.keys().next().value);
}

function followUpCall(text, topic, now) {
  if (!topic || now - topic.at > FOLLOW_UP_WINDOW) return null;
  const prompt = text.replace(/[?!.]+$/, '').toLowerCase();
  if (topic.name === 'get_schedule' && /^and (today|tomorrow)$/.test(prompt)) {
    return { name: 'get_schedule', args: { day: prompt.slice(4) }, link: topic.link };
  }
  if (topic.name !== 'get_next_class') return null;
  const room = /^(?:and )?(?:where is it|where['’]s that|where|what room(?: is it in)?)$/.test(prompt);
  const time = /^(?:and )?(?:when is it|when|what time(?: does it start)?)$/.test(prompt);
  return room || time ? { name: 'get_next_class', args: { detail: room ? 'room' : 'time' }, at: topic.at, link: topic.link } : null;
}

export async function replyToWhatsApp(message, now = new Date(), onDelivered = () => {}) {
  const text = message.text.body.trim();
  const senderId = message.from_user_id ? `user:${message.from_user_id}` : `phone:${message.from}`;
  const code = /^connect\s+compass\s+([a-f0-9]{24})$/i.exec(text);
  if (code) return finishConnection(code[1].toUpperCase(), senderId, message.id);
  if (/^connect\s+compass\b/i.test(text)) return LINK_REQUIRED;

  const reminders = reminderCommand(text);
  if (reminders) {
    const account = await linkedAccount(senderId);
    if (!account) return LINK_REQUIRED;
    if (account.user.role !== ROLES.STUDENT) return 'Reminders are available for linked student accounts.';
    return updateReminderPreferences(account.connection, reminders, message, now);
  }

  if (!text) return 'Send me a message and I’ll help if I can.';
  const greeting = /^(?:say )?(hey|hi|hello)[.!?]*$/i.exec(text);
  if (greeting) return `${greeting[1][0].toUpperCase()}${greeting[1].slice(1).toLowerCase()}!`;
  if (/^(?:(?:what is|what['’]s) (?:the (?:current )?(?:date(?: and time)?|time)|today['’]s date)|what (?:time|day) is it|current (?:date(?: and time)?|time))(?: in Cairo)?(?: now)?[?!.]*$/i.test(text)) {
    return campusClock(now);
  }

  const direct = directCompassCall(text) ?? followUpCall(text, recentTopics.get(senderId), now);
  const account = direct ? null : await linkedAccount(senderId);
  const runTool = async (toolName, args) => {
    const linked = await linkedAccount(senderId);
    const expectedLink = direct?.link ?? (account && linkKey(account.connection));
    if (!linked || (!direct && !expectedLink) || (expectedLink && linkKey(linked.connection) !== expectedLink)) return { allowed: false, content: LINK_REQUIRED };
    const { connection, user } = linked;
    const name = user.role === ROLES.STUDENT ? direct?.studentTool ?? toolName : toolName;
    if (!canRunCompassTool(user.role, name)) {
      return { allowed: false, content: TIMETABLE_TOOLS.has(name)
        ? 'Timetable lookup is available for student accounts.' : 'That Compass lookup is unavailable for your role.' };
    }
    if (name === 'get_recent_changes') {
      const content = await recentChanges(user, connection, now);
      onDelivered(() => WhatsAppConnection.updateOne({ _id: connection._id, senderId, linkedAt: connection.linkedAt }, { $max: { changesCheckedAt: now } }));
      return { allowed: true, content };
    }
    if (name === 'get_daily_briefing') {
      const [classSummary, items] = await Promise.all([
        user.role === ROLES.STUDENT ? timetableReply(user._id, 'get_next_class', {}, now) : null,
        briefingItems(user, now),
      ]);
      if (classSummary?.startsWith('Your next class is ')) rememberTopic(senderId, connection, 'get_next_class', now);
      return { allowed: true, content: [classSummary, ...items].filter(Boolean).join('\n') || 'Nothing urgent is showing in Compass today.' };
    }
    const content = TIMETABLE_TOOLS.has(name)
      ? await timetableReply(user._id, name, args, direct?.at ?? now) : await lookupCompassSummary(name, args, user, now);
    if ((name === 'get_next_class' || name === 'get_schedule') && !direct?.at) rememberTopic(senderId, connection, name, now);
    return { allowed: true, content };
  };

  if (direct) return (await runTool(direct.name, direct.args)).content;

  const reply = await chatWithCompassTools(text.slice(0, 3000).toWellFormed(), { now, role: account?.user.role, runTool });
  return reply ?? 'The Compass assistant is temporarily unavailable. You can still ask for “Current date and time”, “Next class”, “Upcoming classes”, “Today’s schedule”, or “Tomorrow’s schedule”.';
}
