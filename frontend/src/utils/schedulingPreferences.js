import { DEFAULT_SCHEDULE_CONFIG } from '../constants/schedulePeriods.js';

// Pickable days: the GUC teaching week is Sat–Thu, so no Friday preferences.
export const DAYS = [
  ['SAT', 'Saturday'], ['SUN', 'Sunday'], ['MON', 'Monday'],
  ['TUE', 'Tuesday'], ['WED', 'Wednesday'], ['THU', 'Thursday'],
];
// Labels also cover FRI so older saved preferences still read correctly.
const DAY_LABELS = Object.fromEntries([...DAYS, ['FRI', 'Friday']]);

export const COMPONENT_TYPES = [
  ['lecture', 'Lecture'], ['tutorial', 'Tutorial'], ['lab', 'Lab'],
];

const timeZone = 'Africa/Cairo';
const preferenceDateFormatter = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'long',
  timeStyle: 'short',
  timeZone,
});
const deadlineBadgeFormatter = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone });

export function formatPreferenceDate(value) {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? `${preferenceDateFormatter.format(date)} Cairo time` : '';
}

export function preferenceDateParts(value) {
  return Object.fromEntries(deadlineBadgeFormatter.formatToParts(new Date(value)).map(({ type, value }) => [type, value]));
}

export function minuteToTime(value) {
  if (value == null) return '';
  const hours = Math.floor(Number(value) / 60);
  const minutes = Number(value) % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

export function schedulePeriodRange(startTime, endTime) {
  const { periods } = DEFAULT_SCHEDULE_CONFIG;
  const start = periods.find((period) => period.startTime === startTime);
  const end = periods.find((period) => period.endTime === endTime);
  return start && end && start.startTime <= end.startTime ? { start, end } : null;
}

// Accept saved API items as well as the student's editable form representation.
export function preferenceDescription(item, courseOptions = []) {
  const day = DAY_LABELS[item.day] || item.day;
  if (item.kind === 'preferred_day') return `Prefers ${day}`;
  if (item.kind === 'avoided_day') return `Avoids ${day}`;
  if (item.kind === 'day_off') return `Requests ${day} off`;
  if (item.kind === 'preferred_time_range' || item.kind === 'avoided_time_range') {
    const startTime = item.startTime ?? minuteToTime(item.startMinute);
    const endTime = item.endTime ?? minuteToTime(item.endMinute);
    const hours = `${startTime}–${endTime}`;
    const range = schedulePeriodRange(startTime, endTime);
    const periods = range && (range.start === range.end ? range.start.title : `${range.start.title} to ${range.end.title}`);
    const preference = item.kind === 'preferred_time_range' ? 'Prefers' : 'Avoids';
    return `${preference} ${periods ? `${periods} · ${hours}` : hours}`;
  }
  if (item.kind === 'preferred_group') {
    const course = courseOptions.find((option) => option.id === item.course);
    const code = item.course?.code || item.courseCode || course?.code || 'Course unavailable';
    const component = COMPONENT_TYPES.find(([value]) => value === item.componentType)?.[1] || item.componentType;
    return `Prefers ${code} · ${component} · Group ${item.groupNumber}`;
  }
  return 'Scheduling preference';
}
