import { ACCOUNT_STATUS, ROLES, STUDENT_TYPES } from '../constants/index.js';
import { User } from '../models/User.js';
import httpError from '../utils/httpError.js';

const staffOptions = {
  [ROLES.ADVISOR]: [
    ['pendingSlotChanges', 'Slot changes waiting for review', 'When an assigned student’s request has been pending for a day'],
    ['unfinishedSchedules', 'Schedules needing attention', 'Before the advising deadline if assigned students still have unfinished schedules'],
  ],
  [ROLES.COORDINATOR]: [
    ['pendingReviews', 'Reviews waiting for a decision', 'Daily summary of exit exams, extra hours, mandatory course removals, graduation plans, and slot changes, with the oldest item'],
  ],
  [ROLES.ADMINISTRATOR]: [
    ['draftOfferings', 'Draft offerings still unpublished', 'A short summary before the term starts'],
  ],
};
const NOTES_LIMIT = 4000;

function reminderOptions(user) {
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
  return settingsView(user, settings);
}
