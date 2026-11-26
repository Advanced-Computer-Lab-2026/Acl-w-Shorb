const weekdays = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const campusClock = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
// Match the teaching hours used by the course offering rules.
const teachingStart = 8 * 60 + 15;
const teachingEnd = 17 * 60 + 15;

function minutes(time) {
  if (!/^([01]?\d|2[0-3]):[0-5]\d$/.test(time)) return NaN;
  const [hour, minute] = time.split(':').map(Number);
  return hour * 60 + minute;
}

export function timelinePosition(minute, { start, end }) {
  return 100 * Math.max(0, Math.min(1, (minute - start) / (end - start)));
}

export function studentDay(events, instant) {
  const parts = Object.fromEntries(campusClock.formatToParts(instant).map(({ type, value }) => [type, value]));
  // Get the weekday from the Cairo calendar date, independent of the browser's timezone.
  const date = new Date(Date.UTC(+parts.year, +parts.month - 1, +parts.day));
  const day = date.getUTCDay();
  const now = +parts.hour * 60 + +parts.minute;
  const week = events.map((event, index) => ({
    ...event, key: 'class-' + index, start: minutes(event.startTime), end: minutes(event.endTime),
    name: event.courseName || event.courseCode || 'Scheduled class',
  })).filter(event => weekdays.includes(event.day) && event.end > event.start)
    .sort((a, b) => a.start - b.start || a.end - b.end);
  const sessions = week.filter(event => event.day === weekdays[day]);
  // Use the same bounds all week, including any meetings saved outside teaching hours.
  const bounds = week.reduce((range, session) => ({
    start: Math.min(range.start, session.start), end: Math.max(range.end, session.end),
  }), { start: teachingStart, end: teachingEnd });
  const active = sessions.find(event => event.start <= now && now < event.end);
  const upcoming = sessions.find(event => event.start > now);
  return { date: date.toISOString().slice(0, 10), now, sessions, bounds, active, upcoming };
}
