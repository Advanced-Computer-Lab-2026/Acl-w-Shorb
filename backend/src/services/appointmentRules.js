// Pure rules for the Advising Desk (office hours). No database access, so they run under `node --test`.

const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** "09:30" -> 570; null for anything that is not a 24-hour HH:MM time. */
export function parseTime(value) {
  const match = TIME_PATTERN.exec(typeof value === 'string' ? value.trim() : '');
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

export const SLOT_MIN_MINUTES = 30;
export const SLOT_MAX_MINUTES = 240;

/** Why a slot's times are not allowed, or null when they are. */
export function slotTimeProblem(startMinute, endMinute) {
  if (startMinute == null || endMinute == null) return 'Enter the start and end times as HH:MM';
  if (startMinute >= endMinute) return 'Start time must be before end time';
  if (endMinute - startMinute < SLOT_MIN_MINUTES) return `A slot must be at least ${SLOT_MIN_MINUTES} minutes`;
  if (endMinute - startMinute > SLOT_MAX_MINUTES) return `A slot cannot be longer than ${SLOT_MAX_MINUTES / 60} hours`;
  return null;
}

/**
 * An advising student books office hours only with their own assigned advisor.
 * Returns the refusal message, or null when the booking is allowed.
 */
export function bookingAdvisorProblem(student, slot) {
  const assigned = student?.assignedAdvisor?._id ?? student?.assignedAdvisor;
  if (!assigned) return 'You have no assigned advisor yet, so you cannot book office hours';
  const slotAdvisor = slot?.advisor?._id ?? slot?.advisor;
  if (String(assigned) !== String(slotAdvisor)) return 'You can only book office hours with your assigned advisor';
  return null;
}
