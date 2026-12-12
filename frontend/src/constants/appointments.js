// Advising Desk (office hours): labels and formatting shared by the advisor and student pages.
// Pure helpers (no React), mirroring backend/src/services/appointmentRules.js where they validate.

export const DAY_ORDER = Object.freeze(['SAT', 'SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI']);
export const DAY_LABELS = Object.freeze({
  SAT: 'Saturday', SUN: 'Sunday', MON: 'Monday', TUE: 'Tuesday', WED: 'Wednesday', THU: 'Thursday', FRI: 'Friday',
});
export const DAY_OPTIONS = DAY_ORDER.map((value) => ({ value, label: DAY_LABELS[value] }));

export const SLOT_STATUS_LABELS = Object.freeze({ draft: 'Draft', published: 'Published', cancelled: 'Cancelled' });

export const APPOINTMENT_STATUS_LABELS = Object.freeze({
  booked: 'Booked',
  checked_in: 'Checked in',
  serving: 'With the advisor',
  completed: 'Completed',
  no_show: 'No-show',
  cancelled: 'Cancelled',
});
export const APPOINTMENT_STATUS_OPTIONS = Object.entries(APPOINTMENT_STATUS_LABELS).map(([value, label]) => ({ value, label }));

// Still ahead of the student: it can be checked in to, cancelled or is being served.
export const ACTIVE_APPOINTMENT_STATUSES = Object.freeze(['booked', 'checked_in', 'serving']);
export const isActiveAppointment = (appointment) => ACTIVE_APPOINTMENT_STATUSES.includes(appointment?.status);

// Same limits as the API (appointmentRules.slotTimeProblem).
export const SLOT_MIN_MINUTES = 30;
export const SLOT_MAX_MINUTES = 240;

const CAIRO = 'Africa/Cairo';

/** 570 -> "09:30". */
export function formatMinutes(minutes) {
  if (minutes == null || !Number.isFinite(Number(minutes))) return '';
  const h = Math.floor(minutes / 60).toString().padStart(2, '0');
  const m = (minutes % 60).toString().padStart(2, '0');
  return `${h}:${m}`;
}

/** "09:00–10:30" for a slot, or '' when it is missing. */
export function slotTimeRange(slot) {
  if (slot?.startMinute == null || slot?.endMinute == null) return '';
  return `${formatMinutes(slot.startMinute)}–${formatMinutes(slot.endMinute)}`;
}

/** "09:30" -> 570; null when it is not a 24-hour HH:MM time. */
export function parseTime(value) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value || '');
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

/** Why a slot's times are not allowed ('' when they are). */
export function slotTimeProblem(startTime, endTime) {
  const start = parseTime(startTime);
  const end = parseTime(endTime);
  if (start == null || end == null) return 'Enter both times.';
  if (start >= end) return 'The end time must be after the start time.';
  if (end - start < SLOT_MIN_MINUTES) return `A slot must be at least ${SLOT_MIN_MINUTES} minutes long.`;
  if (end - start > SLOT_MAX_MINUTES) return `A slot can be at most ${SLOT_MAX_MINUTES / 60} hours long.`;
  return '';
}

/** Slots in week order (Saturday first, as at GUC), then by start time. */
export function sortSlots(slots = []) {
  return [...slots].sort((a, b) => (DAY_ORDER.indexOf(a.day) - DAY_ORDER.indexOf(b.day)) || (a.startMinute - b.startMinute));
}

const validDate = (value) => {
  const date = value ? new Date(value) : null;
  return date && Number.isFinite(date.getTime()) ? date : null;
};

/** "Mon 14 Dec 2026" in Cairo time. */
export function formatAppointmentDate(value) {
  const date = validDate(value);
  return date
    ? new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: CAIRO }).format(date)
    : 'Not recorded';
}

/** "Monday 14 December 2026" in Cairo time. */
export function formatAppointmentDateLong(value) {
  const date = validDate(value);
  return date
    ? new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: CAIRO }).format(date)
    : 'Not recorded';
}

/** "10:05" in Cairo time. */
export function formatClock(value) {
  const date = validDate(value);
  return date ? new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: CAIRO }).format(date) : '';
}

/** The calendar day in Cairo as YYYY-MM-DD (toISOString would give UTC's day, which is behind Cairo after midnight). */
export function cairoDay(value = new Date()) {
  const date = validDate(value);
  return date ? new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: CAIRO }).format(date) : '';
}

/** The next date (YYYY-MM-DD, today included) that falls on a slot's weekday, counted from a Cairo day. */
export function nextDayOn(day, from = cairoDay()) {
  const target = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'].indexOf(day);
  if (target < 0 || !from) return from;
  const date = new Date(`${from}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + ((target - date.getUTCDay() + 7) % 7));
  return date.toISOString().slice(0, 10);
}

/** The page to open from a QR code: scanning it with a phone opens the check-in for that appointment. */
export function checkInUrl(qrCode, appointmentId, origin = typeof window === 'undefined' ? '' : window.location.origin) {
  const params = new URLSearchParams({ code: qrCode || '' });
  if (appointmentId) params.set('id', appointmentId);
  return `${origin}/student/appointments/qr-checkin?${params}`;
}
