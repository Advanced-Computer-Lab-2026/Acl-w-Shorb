import { useState } from 'react';
import Dialog from './ui/Dialog';
import CourseDetailModal from './CourseDetailModal';
import './ScheduleGrid.css';

// Modular configuration for class periods by major.
// eslint-disable-next-line react-refresh/only-export-components
export const MAJOR_PERIOD_CONFIGS = {
  engineering: {
    id: 'engineering',
    name: 'Engineering Major',
    periods: [
      { id: 'P1', title: '1st Period', startTime: '08:15', endTime: '09:45' },
      { id: 'P2', title: '2nd Period', startTime: '10:00', endTime: '11:30' },
      { id: 'P3', title: '3rd Period', startTime: '11:45', endTime: '13:15' },
      { id: 'P4', title: '4th Period', startTime: '13:45', endTime: '15:15' },
      { id: 'P5', title: '5th Period', startTime: '15:45', endTime: '17:15' },
    ],
  },
  management: {
    id: 'management',
    name: 'Management Major',
    periods: [
      { id: 'P1', title: '1st Period', startTime: '08:30', endTime: '10:00' },
      { id: 'P2', title: '2nd Period', startTime: '10:15', endTime: '11:45' },
      { id: 'P3', title: '3rd Period', startTime: '12:00', endTime: '13:30' },
      { id: 'P4', title: '4th Period', startTime: '14:00', endTime: '15:30' },
      { id: 'P5', title: '5th Period', startTime: '15:45', endTime: '17:15' },
    ],
  },
};

// GUC teaches Saturday to Thursday.
const DAYS_MAP = [
  { code: 'SAT', label: 'Saturday' },
  { code: 'SUN', label: 'Sunday' },
  { code: 'MON', label: 'Monday' },
  { code: 'TUE', label: 'Tuesday' },
  { code: 'WED', label: 'Wednesday' },
  { code: 'THU', label: 'Thursday' },
];

const parseTimeToMinutes = (timeStr) => {
  if (!timeStr) return 0;
  const [h, m] = timeStr.split(':').map(Number);
  return h * 60 + m;
};

export default function ScheduleGrid({
  events = [],
  scheduledEvents = events,
  highlightedCourseCode,
  highlightedEvent,
  onEventClick,
  isEventDisabled,
  fitToWidth = false,
  simplifiedSlots = false,
  compact = false,
  majorConfig = MAJOR_PERIOD_CONFIGS.engineering,
}) {
  const [selectedEvent, setSelectedEvent] = useState(null);
  const { periods } = majorConfig;
  const activeDays = new Set(scheduledEvents.map(({ day }) => day));
  const coursesBySlot = new Map();

  // "SAT-P2": the day and period a class falls in, or null when it fits no period.
  const slotKey = (event) => {
    const eventStart = parseTimeToMinutes(event.startTime);
    const period = periods.find(({ startTime, endTime }) => {
      const periodStart = parseTimeToMinutes(startTime);
      return Math.abs(eventStart - periodStart) <= 15
        || (eventStart >= periodStart && eventStart < parseTimeToMinutes(endTime));
    });
    return period ? `${event.day}-${period.id}` : null;
  };
  // Taken periods come from the whole schedule, so a class hidden by a filter never leaves its period "Free".
  const takenSlots = new Set(scheduledEvents.map(slotKey).filter(Boolean));

  for (const event of events) {
    const key = slotKey(event);
    if (!key) continue;
    const courses = coursesBySlot.get(key) ?? [];
    courses.push(event);
    coursesBySlot.set(key, courses);
  }

  // The classes in one day and period, each a button that opens the course (or picks it for a slot change).
  const renderClasses = (code, label, column) => (coursesBySlot.get(`${code}-${column.id}`) ?? []).map((event, index) => {
    const highlighted = onEventClick ? event === highlightedEvent
      : Boolean(highlightedCourseCode && event.courseCode === highlightedCourseCode);
    const dimmed = Boolean((onEventClick ? highlightedEvent : highlightedCourseCode) && !highlighted);
    const type = event.type || event.slotLabel;
    const time = `${event.startTime}–${event.endTime}`;
    const usesPeriodTime = event.startTime === column.startTime && event.endTime === column.endTime;
    return (
      <button
        type="button"
        key={`${event.courseCode}-${index}`}
        className="timetable-event"
        data-highlighted={highlighted}
        data-dimmed={dimmed}
        disabled={isEventDisabled?.(event)}
        aria-pressed={onEventClick ? highlighted : undefined}
        aria-label={`[${event.courseCode || 'Course'}] ${event.courseName || ''}, ${type || 'class'}, ${label}, ${time}${event.room ? `, ${event.room}` : ''}. ${onEventClick ? 'Select for slot-change request' : 'View course details'}`}
        onClick={() => onEventClick ? onEventClick(event) : setSelectedEvent(event)}
      >
        <span className="timetable-course">{event.courseName || event.courseCode}</span>
        <span className="timetable-meta">
          {[event.courseName && event.courseCode, type, !simplifiedSlots && event.room].filter(Boolean).join(' · ')}
        </span>
        {!simplifiedSlots && !usesPeriodTime && <span className="timetable-meta">{time}</span>}
      </button>
    );
  });

  return (
    <>
      <div className="timetable-frame">
        <p className="timetable-scroll-hint" data-fit={fitToWidth}>Scroll across to see all periods.</p>
        <div className="timetable-scroll" role="region" aria-label="Weekly timetable" tabIndex={0}>
          <table className="schedule-grid timetable" data-fit={fitToWidth} data-compact={compact}>
            <caption className="sr-only">Class times by day and period</caption>
            <colgroup>
              <col className="timetable-day" />
              {periods.map(({ id }) => <col key={id} />)}
            </colgroup>
            <thead>
              <tr>
                <th scope="col">Day</th>
                {periods.map((column) => (
                  <th key={column.id} scope="col">
                    <span className="timetable-time">{column.startTime}–{column.endTime}</span>
                    <span className="timetable-period">{column.title}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {DAYS_MAP.map(({ code, label }) => (
                <tr key={code}>
                  <th scope="row">{label}</th>
                  {activeDays.has(code) ? periods.map((column) => (
                    // A day with classes: every period without one says "Free".
                    takenSlots.has(`${code}-${column.id}`)
                      ? <td key={column.id}>{renderClasses(code, label, column)}</td>
                      : <td key={column.id} className="timetable-free">Free</td>
                  )) : (
                    <td className="timetable-day-off" colSpan={periods.length}>Day off</td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Dialog
        open={Boolean(selectedEvent)}
        onClose={() => setSelectedEvent(null)}
        title={selectedEvent?.courseName || 'Course details'}
        size="md"
      >
        <CourseDetailModal event={selectedEvent} />
      </Dialog>
    </>
  );
}
