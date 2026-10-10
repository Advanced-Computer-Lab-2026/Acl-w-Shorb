import { CalendarDays, Clock3, MapPin } from 'lucide-react';
import { COMPONENT_LABELS } from '../constants/student';
import { entityId, itemSections, scheduleItems } from '../utils/schedule';

const DAY_ORDER = ['SAT', 'SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI'];
const DAY_LABELS = { SAT: 'Saturday', SUN: 'Sunday', MON: 'Monday', TUE: 'Tuesday', WED: 'Wednesday', THU: 'Thursday', FRI: 'Friday' };

function minutesToTime(value) {
  if (!Number.isFinite(value)) return '';
  return `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
}

function meetingTime(meeting) {
  const start = meeting.startTime || minutesToTime(meeting.startMinute);
  const end = meeting.endTime || minutesToTime(meeting.endMinute);
  return start && end ? `${start}–${end}` : 'Time unavailable';
}

function sectionName(section) {
  return section.label || (section.groupNumber != null ? `Group ${section.groupNumber}` : 'Assigned section');
}

export default function WeeklySchedule({ schedule, emptyMessage = 'No schedule details are available.' }) {
  const entries = scheduleItems(schedule).flatMap((item) => itemSections(item).flatMap((section) => {
    const meetings = Array.isArray(section.meetings) && section.meetings.length ? section.meetings : [null];
    return meetings.map((meeting) => ({ id: `${entityId(item)}-${section.type}-${entityId(meeting) || meeting?.day || 'meeting'}`, courseCode: item.courseCode || item.code || item.course?.code || 'Course', courseName: item.courseName || item.name || item.course?.name || '', type: section.type, section: sectionName(section), meeting }));
  }));
  if (!entries.length) return <div className="rounded-xl border border-dashed border-gray-300 bg-gray-50 p-6 text-center text-sm text-gray-500">{emptyMessage}</div>;
  const grouped = DAY_ORDER.map((day) => ({ day, entries: entries.filter((entry) => entry.meeting?.day === day) })).filter((group) => group.entries.length);
  const unscheduled = entries.filter((entry) => !entry.meeting?.day);
  return <div className="space-y-4">{[...grouped, ...(unscheduled.length ? [{ day: 'OTHER', entries: unscheduled }] : [])].map((group) => <section key={group.day} className="overflow-hidden rounded-xl border border-gray-200 bg-white"><div className="flex items-center gap-2 border-b border-gray-100 bg-gray-50 px-4 py-3"><CalendarDays className="h-4 w-4 text-indigo-600" /><h4 className="text-sm font-semibold text-gray-900">{DAY_LABELS[group.day] || 'Schedule details'}</h4></div><div className="divide-y divide-gray-100">{group.entries.map((entry) => <div key={entry.id} className="grid gap-2 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"><div><p className="text-sm font-semibold text-gray-900">{entry.courseCode}{entry.courseName ? ` — ${entry.courseName}` : ''}</p><p className="mt-1 text-xs font-medium text-gray-500">{COMPONENT_LABELS[entry.type] || entry.type} · {entry.section}</p></div><div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-600 sm:justify-end"><span className="inline-flex items-center gap-1"><Clock3 className="h-3.5 w-3.5" />{entry.meeting ? meetingTime(entry.meeting) : 'Time unavailable'}</span><span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" />{entry.meeting?.room || 'Room unavailable'}</span></div></div>)}</div></section>)}</div>;
}
