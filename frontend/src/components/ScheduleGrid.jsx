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

  for (const event of events) {
    const eventStart = parseTimeToMinutes(event.startTime);
    const period = periods.find(({ startTime, endTime }) => {
      const periodStart = parseTimeToMinutes(startTime);
      return Math.abs(eventStart - periodStart) <= 15
        || (eventStart >= periodStart && eventStart < parseTimeToMinutes(endTime));
    });
    if (!period) continue;
    const key = `${event.day}-${period.id}`;
    const courses = coursesBySlot.get(key) ?? [];
    courses.push(event);
    coursesBySlot.set(key, courses);
  }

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
                    <td key={column.id}>
                      {(coursesBySlot.get(`${code}-${column.id}`) ?? []).map((event, index) => {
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
                      })}
                    </td>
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
