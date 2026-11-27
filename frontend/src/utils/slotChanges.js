import { SLOT_CHANGE_STATUS, DAY_LABELS } from '../constants/slotChanges.js';
import { DAY_SHORT } from '../constants/courseOfferings.js';
import { entityId } from './schedule.js';

export function hasPendingSlotRequest(requests, scheduleId, itemId, componentType, meetingId) {
  return requests.some((request) => request.status === SLOT_CHANGE_STATUS.PENDING
    && entityId(request.scheduleId) === entityId(scheduleId)
    && entityId(request.scheduleItemId) === entityId(itemId)
    && request.componentType === componentType
    && (!meetingId || !request.meetingId || entityId(request.meetingId) === entityId(meetingId)));
}

export function sectionLabel(section) {
  return section?.label || (section?.groupNumber != null ? `Group ${section.groupNumber}` : 'Slot details unavailable');
}

function clockTime(time, minutes) {
  if (time) return time;
  if (!Number.isFinite(minutes)) return '';
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

export function meetingLabel(meeting) {
  const start = clockTime(meeting.startTime, meeting.startMinute);
  const end = clockTime(meeting.endTime, meeting.endMinute);
  return [DAY_LABELS[meeting.day] || meeting.day, start && end ? `${start}–${end}` : 'Time unavailable', meeting.room].filter(Boolean).join(' · ');
}

// "Wed 11:45–13:15" without the room, for tables with a separate Location column (like the admin offering page).
export function meetingTime(meeting) {
  const start = clockTime(meeting.startTime, meeting.startMinute);
  const end = clockTime(meeting.endTime, meeting.endMinute);
  return `${DAY_SHORT[meeting.day] || meeting.day} ${start && end ? `${start}–${end}` : 'time unavailable'}`;
}

export function formatRequestDate(value) {
  if (!value) return 'Date unavailable';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Date unavailable'
    : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}
