import { TERM_DEADLINE_FIELDS, toDayInput } from '../../constants/terms.js';

const DAY_MS = 86_400_000;
const monthFormat = new Intl.DateTimeFormat('en-GB', {
  month: 'long', year: 'numeric', timeZone: 'UTC',
});
export const monthLabel = (month) => monthFormat.format(new Date(`${month}-01`));

export function shiftMonth(month, offset) {
  const date = new Date(`${month}-01`);
  date.setUTCMonth(date.getUTCMonth() + offset);
  return toDayInput(date).slice(0, 7);
}

export function calendarDays(month) {
  const first = new Date(`${month}-01`);
  const offset = (first.getUTCDay() + 6) % 7;
  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(first.getTime() + (index - offset) * DAY_MS);
    const day = toDayInput(date);
    return day.startsWith(`${month}-`) ? day : null;
  });
}

export function termDashboardDates(term, now, { advisingOnly = false } = {}) {
  const timeZone = term.timezone || 'Africa/Cairo';
  const localDate = new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeZone });
  const localTime = new Intl.DateTimeFormat('en-GB', { timeStyle: 'short', timeZone });
  const today = localDate.format(now);
  const start = toDayInput(term.termStart);
  const end = toDayInput(term.termEnd);
  const events = [];

  const addDay = (value, label, deadline = false) => {
    if (!value) return;
    events.push({ day: toDayInput(value), label, deadline });
  };

  addDay(term.termStart, 'Term starts');
  addDay(term.teachingStart, 'Teaching starts');
  addDay(term.teachingEnd, 'Teaching ends');
  addDay(term.termEnd, 'Term ends');
  if (!advisingOnly) addDay(term.installment?.dueDate, term.installment?.label || 'Installment due', true);

  for (const { name, label } of TERM_DEADLINE_FIELDS) {
    if (advisingOnly && name !== 'advisingDeadline') continue;
    const value = advisingOnly ? term.advisingClosesAt ?? term[name] : term[name];
    if (!value) continue;
    const instant = new Date(value);
    events.push({ day: localDate.format(instant), time: localTime.format(instant), instant, label, deadline: true });
  }

  events.sort((a, b) => a.day.localeCompare(b.day) || (a.time || '').localeCompare(b.time || ''));
  const byDay = new Map();
  for (const event of events) {
    if (!byDay.has(event.day)) byDay.set(event.day, []);
    byDay.get(event.day).push(event);
  }

  const nextDeadline = events.find(({ day, instant, deadline }) => (
    deadline && (instant ? instant >= now : day >= today)
  ));

  const advisingDeadline = advisingOnly ? events.find(({ deadline }) => deadline) : undefined;
  return { today, start, end, byDay, nextDeadline, advisingDeadline };
}
