import { ACCOUNT_STATUS, ROLES, STUDENT_TYPES } from '../constants/index.js';
import { User } from '../models/User.js';
import WhatsAppConnection from '../models/WhatsAppConnection.js';
import { createWhatsAppChat } from './whatsappChat.js';
import { replyStyle } from './whatsappReplyStyle.js';
import httpError from '../utils/httpError.js';

const staffOptions = {
  [ROLES.ADVISOR]: [
    ['pendingSlotChanges', 'Slot changes waiting for review', 'When an assigned student’s request has been pending for a day'],
    ['unfinishedSchedules', 'Schedules needing attention', '24 hours before the advising deadline if assigned students still have unfinished schedules'],
  ],
  [ROLES.COORDINATOR]: [
    ['pendingReviews', 'Reviews waiting for a decision', 'Daily at 9 AM Cairo time, with the count and oldest request in each review queue'],
  ],
  [ROLES.ADMINISTRATOR]: [
    ['draftOfferings', 'Draft offerings still unpublished', 'A short summary 24 hours before the term starts'],
  ],
};
const NOTES_LIMIT = 4000;

export function reminderOptions(user) {
  const cutoff = user.studentType === STUDENT_TYPES.ADVISING ? 'advising' : 'schedule swap';
  const rows = user.role === ROLES.STUDENT ? [
    ['nextClass', 'Next class', '30 minutes before class starts'],
    ['closingDeadlines', 'Closing deadlines', `24 hours before the ${cutoff} cutoff`],
  ] : staffOptions[user.role] ?? [];
  return rows.map(([id, label, description]) => ({ id, label, description }));
}

function settingsView(user, saved) {
  const options = reminderOptions(user);
  return {
    options, notes: saved?.notes ?? '', notesLimit: NOTES_LIMIT,
    reminders: Object.fromEntries(options.map(({ id }) => [id, saved?.reminders?.[id] === true])),
  };
}

export async function getWhatsAppSettings(user) {
  const record = await User.findById(user._id).select('+whatsappSettings').lean();
  if (!record || record.accountStatus !== ACCOUNT_STATUS.ACTIVE) throw httpError(404, 'Compass account is unavailable.');
  return settingsView(record, record.whatsappSettings);
}

export async function saveWhatsAppSettings(user, input) {
  const { reminders, notes } = input ?? {};
  const allowed = new Set(reminderOptions(user).map(({ id }) => id));
  if (!reminders || typeof reminders !== 'object' || Array.isArray(reminders)
    || typeof notes !== 'string' || notes.length > NOTES_LIMIT
    || Object.keys(input).some((key) => !['reminders', 'notes'].includes(key))
    || Object.keys(reminders).length !== allowed.size
    || Object.entries(reminders).some(([key, value]) => !allowed.has(key) || typeof value !== 'boolean')) {
    throw httpError(400, 'Invalid WhatsApp settings for this account.');
  }
  const settings = { reminders, notes };
  const { matchedCount } = await User.updateOne({
    _id: user._id, role: user.role, accountStatus: ACCOUNT_STATUS.ACTIVE,
    ...(user.role === ROLES.STUDENT && { studentType: user.studentType }),
  }, { $set: { whatsappSettings: settings } }, { runValidators: true });
  if (!matchedCount) throw httpError(409, 'Your account changed. Reopen the panel and try again.');
  // Prepare the style outside the delivery path. Saved Notes remain usable
  // even if the model is offline, and chat retries on demand.
  WhatsAppConnection.findById(user._id).select('linkedAt').lean()
    .then(link => {
      if (link?.linkedAt) return replyStyle(user._id, notes, createWhatsAppChat(Date.now()+35000));
    }).catch(() => {});
  return settingsView(user, settings);
}
