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

export function minuteToTime(value) {
  if (value == null) return '';
  const hours = Math.floor(Number(value) / 60);
  const minutes = Number(value) % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

// Accept saved API items as well as the student's editable form representation.
export function preferenceDescription(item, courseOptions = []) {
  const day = DAY_LABELS[item.day] || item.day;
  const start = item.startTime ?? minuteToTime(item.startMinute);
  const end = item.endTime ?? minuteToTime(item.endMinute);
  if (item.kind === 'preferred_day') return `Prefers ${day}`;
  if (item.kind === 'avoided_day') return `Avoids ${day}`;
  if (item.kind === 'day_off') return `Requests ${day} off`;
  if (item.kind === 'preferred_time_range') return `Prefers ${start}–${end}`;
  if (item.kind === 'avoided_time_range') return `Avoids ${start}–${end}`;
  if (item.kind === 'preferred_group') {
    const course = courseOptions.find((option) => option.id === item.course);
    const code = item.course?.code || item.courseCode || course?.code || 'Course unavailable';
    const component = COMPONENT_TYPES.find(([value]) => value === item.componentType)?.[1] || item.componentType;
    return `Prefers ${code} · ${component} · Group ${item.groupNumber}`;
  }
  return 'Scheduling preference';
}
