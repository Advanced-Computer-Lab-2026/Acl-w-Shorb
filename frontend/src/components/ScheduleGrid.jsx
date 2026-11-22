import { useMemo, useState } from 'react';
import Modal from './Modal';
import CourseDetailModal from './CourseDetailModal';

// Modular configuration for major period timings and breaks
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
    breaks: [
      { id: 'B1', title: 'Break', startTime: '09:45', endTime: '10:00', afterPeriodIndex: 0 },
      { id: 'B2', title: 'Break', startTime: '13:15', endTime: '13:45', afterPeriodIndex: 2 },
      { id: 'B3', title: 'Break', startTime: '15:15', endTime: '15:45', afterPeriodIndex: 3 },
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
    breaks: [
      { id: 'B1', title: 'Break', startTime: '10:00', endTime: '10:15', afterPeriodIndex: 0 },
      { id: 'B2', title: 'Break', startTime: '13:30', endTime: '14:00', afterPeriodIndex: 2 },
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

// Deterministic color palette generator per course
const generateCourseColor = (courseCode) => {
  const palette = [
    { bg: 'bg-indigo-600', hover: 'hover:bg-indigo-700', badge: 'bg-indigo-800' },
    { bg: 'bg-emerald-600', hover: 'hover:bg-emerald-700', badge: 'bg-emerald-800' },
    { bg: 'bg-amber-600', hover: 'hover:bg-amber-700', badge: 'bg-amber-800' },
    { bg: 'bg-rose-600', hover: 'hover:bg-rose-700', badge: 'bg-rose-800' },
    { bg: 'bg-cyan-600', hover: 'hover:bg-cyan-700', badge: 'bg-cyan-800' },
    { bg: 'bg-purple-600', hover: 'hover:bg-purple-700', badge: 'bg-purple-800' },
    { bg: 'bg-teal-600', hover: 'hover:bg-teal-700', badge: 'bg-teal-800' },
    { bg: 'bg-blue-600', hover: 'hover:bg-blue-700', badge: 'bg-blue-800' },
  ];

  if (!courseCode) return palette[0];
  let hash = 0;
  for (let i = 0; i < courseCode.length; i++) {
    hash = courseCode.charCodeAt(i) + ((hash << 5) - hash);
  }
  return palette[Math.abs(hash) % palette.length];
};

const ScheduleGrid = ({
  events = [],
  highlightedCourseCode,
  highlightedEvent,
  onEventClick,
  isEventDisabled,
  fitToWidth = false,
  simplifiedSlots = false,
  compact = false,
  editorial = false,
  scheduledEvents = events,
  majorConfig = MAJOR_PERIOD_CONFIGS.engineering
}) => {
  const [selectedEvent, setSelectedEvent] = useState(null);
  const periods = majorConfig.periods;

  // Build ordered list of columns (periods + breaks)
  const columns = useMemo(() => {
    const cols = [];
    const periods = majorConfig.periods;
    const breaks = editorial ? [] : (majorConfig.breaks || []);
    periods.forEach((period, idx) => {
      cols.push({ ...period, isBreak: false });
      const breakAfter = breaks.find((b) => b.afterPeriodIndex === idx);
      if (breakAfter) {
        cols.push({ ...breakAfter, isBreak: true });
      }
    });
    return cols;
  }, [majorConfig, editorial]);

  // Calculate which days have no events to mark them as "Days Off"
  const daysStatus = useMemo(() => {
    const activeDays = new Set(scheduledEvents.map(e => e.day));
    return DAYS_MAP.map(day => ({
      ...day,
      isOff: !activeDays.has(day.code)
    }));
  }, [scheduledEvents]);

  // Helper to match an event to a period column
  const getPeriodColumnIndex = (event) => {
    const eventStart = parseTimeToMinutes(event.startTime);

    const periodIdx = periods.findIndex((p) => {
      const pStart = parseTimeToMinutes(p.startTime);
      const pEnd = parseTimeToMinutes(p.endTime);
      return Math.abs(eventStart - pStart) <= 15 || (eventStart >= pStart && eventStart < pEnd);
    });

    if (periodIdx === -1) return -1;

    const period = periods[periodIdx];
    return columns.findIndex((c) => !c.isBreak && c.id === period.id);
  };

  const handleCardClick = (event) => {
    if (onEventClick) {
      onEventClick(event);
      return;
    }
    setSelectedEvent(event);
  };

  const renderEvent = (event, index) => {
    const dayIndex = DAYS_MAP.findIndex((day) => day.code === event.day);
    const periodIndex = getPeriodColumnIndex(event);
    if (dayIndex === -1 || periodIndex === -1) return null;

    const row = dayIndex + 2;
    const column = periodIndex + 2;
    const color = editorial ? null : generateCourseColor(event.courseCode);
    const slotType = event.type || event.slotLabel;
    const highlighted = onEventClick ? event === highlightedEvent : Boolean(highlightedCourseCode && event.courseCode === highlightedCourseCode);
    const dimmed = onEventClick ? Boolean(highlightedEvent && !highlighted) : Boolean(highlightedCourseCode && event.courseCode !== highlightedCourseCode);

    return (
      <button
        type="button"
        key={`${event.courseCode}-${index}`}
        onClick={() => handleCardClick(event)}
        disabled={isEventDisabled?.(event)}
        aria-pressed={onEventClick ? highlighted : undefined}
        aria-label={`${event.courseCode}, ${event.courseName || ''}, ${event.type || 'class'}, ${event.day}, ${event.startTime} to ${event.endTime}. ${onEventClick ? 'Select for slot-change request' : 'View course details'}`}
        style={{
          gridRowStart: row,
          gridRowEnd: row + 1,
          gridColumnStart: column,
          gridColumnEnd: column + 1,
        }}
        className={`z-10 m-0.5 p-2 rounded-lg text-left cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-900 motion-reduce:transition-none flex flex-col justify-between disabled:cursor-not-allowed disabled:saturate-50 ${editorial ? 'schedule-class transition-colors duration-150' : `text-white shadow-xs transition-all duration-150 hover:shadow-md ${color.bg} ${color.hover}`} ${highlighted ? 'ring-2 ring-indigo-950 ring-offset-2' : ''} ${dimmed ? 'opacity-50 hover:opacity-100 focus:opacity-100' : ''}`}
      >
        {editorial ? (
          <>
            <span className="schedule-class-name">{event.courseName || event.courseCode}</span>
            <span className="schedule-class-meta">
              {slotType}
              {slotType && event.room && ' · '}
              {event.room && <strong>{event.room}</strong>}
            </span>
          </>
        ) : (
          <>
            <div className={simplifiedSlots ? 'min-w-0 w-full' : undefined}>
              <div className={`flex justify-between items-start gap-1 ${simplifiedSlots ? 'flex-col' : fitToWidth ? 'flex-wrap' : ''}`}>
                <span className={`min-w-0 font-bold text-[11px] uppercase tracking-wide ${simplifiedSlots ? 'max-w-full truncate' : fitToWidth ? '' : 'truncate'}`}>
                  {event.courseCode}
                </span>
                <span className={`shrink-0 text-[9px] px-1 py-0.5 rounded font-semibold ${color.badge}`}>
                  {event.type ? event.type.toUpperCase() : event.slotLabel}
                </span>
              </div>
              <p title={simplifiedSlots ? event.courseName : undefined} className={`text-[11px] font-medium opacity-90 mt-0.5 ${simplifiedSlots ? 'truncate' : fitToWidth ? '' : 'line-clamp-1'}`}>
                {event.courseName}
              </p>
            </div>

            {!simplifiedSlots && <div className="text-[10px] opacity-80 flex flex-wrap justify-between items-center gap-x-2 mt-1.5 pt-1 border-t border-white/20 font-medium">
              <span className={`min-w-0 ${fitToWidth ? '' : 'truncate'}`}>{event.room}</span>
              <span className={fitToWidth ? '' : 'whitespace-nowrap'}>{event.startTime} - {event.endTime}</span>
            </div>}
          </>
        )}
      </button>
    );
  };

  return (
    <div
      className={`flex flex-col gap-4 w-full pb-4 ${fitToWidth ? 'min-w-0' : 'overflow-x-auto'}${editorial ? ' student-timetable-scroll' : ''}`}
      role={editorial ? 'region' : undefined}
      aria-label={editorial ? 'Weekly timetable' : undefined}
      tabIndex={editorial ? 0 : undefined}
    >
      {/* Grid Container */}
      <div
        className={`schedule-grid grid gap-1 bg-gray-100 p-1.5 rounded-xl border border-gray-200 w-full ${fitToWidth ? '[&>*]:min-w-0 [&>*]:break-words' : ''}${editorial ? ' student-timetable-grid' : ''}`}
        style={{
          gridTemplateColumns: `${fitToWidth ? '72px' : '100px'} ${columns
            .map((c) => (c.isBreak ? (fitToWidth ? '40px' : 'var(--schedule-break-width, 48px)') : (fitToWidth ? 'minmax(0, 1fr)' : 'minmax(var(--schedule-period-min, 150px), 1fr)')))
            .join(' ')}`,
          minWidth: fitToWidth ? 0 : 'var(--schedule-min-width, 960px)',
          gridTemplateRows: editorial
            ? `auto ${daysStatus.map(({ isOff }) => `minmax(${isOff ? 44 : 80}px, auto)`).join(' ')}`
            : `auto repeat(${DAYS_MAP.length}, minmax(${compact ? 56 : 80}px, auto))`,
        }}
      >
        {/* Header Corner */}
        <div className="bg-white rounded-lg p-2 flex items-center justify-center font-semibold text-xs text-gray-400 border border-gray-100">
          
        </div>

        {/* X-Axis Header: Periods & Breaks */}
        {columns.map((col, idx) => (
          <div
            key={idx}
            className={`rounded-lg ${fitToWidth && col.isBreak ? 'p-0.5' : 'p-2'} text-center flex flex-col justify-center border shadow-2xs ${
              col.isBreak
                ? 'bg-gray-50 border-dashed border-gray-200 text-gray-400'
                : 'bg-white border-gray-100 text-gray-700'
            }`}
          >
            {editorial ? (
              <>
                <span className="schedule-period-time">{col.startTime}–{col.endTime}</span>
                <span className="schedule-period-label">Period {idx + 1}</span>
              </>
            ) : (
              <>
                <span className="text-xs font-bold">{col.title}</span>
                <span className="text-[10px] text-gray-400 font-medium mt-0.5">
                  {col.startTime} - {col.endTime}
                </span>
              </>
            )}
          </div>
        ))}

        {/* Y-Axis: Days */}
        {daysStatus.map((dayObj, idx) => (
          <div
            key={dayObj.code}
            className={`rounded-lg px-2 py-3 font-bold flex items-center justify-center shadow-2xs border transition-colors ${editorial ? 'text-sm' : 'text-xs'} ${
              dayObj.isOff 
                ? 'bg-gray-50 text-gray-400 border-gray-200/60' // Dim the day label if it's a day off
                : 'bg-white text-gray-700 border-gray-100'
            }`}
            style={{ gridRowStart: idx + 2, gridColumnStart: 1 }}
          >
            {dayObj.label}
          </div>
        ))}

        {/* Empty Cells & Days Off Overlays */}
        {daysStatus.map((dayObj, dayIdx) => {
          if (dayObj.isOff) {
            // Render a single wide block for the Day Off
            return (
              <div
                key={`day-off-${dayIdx}`}
                className={`rounded-lg bg-gray-50 border-2 border-dashed border-gray-200 flex items-center justify-center ${editorial ? 'min-h-0' : compact ? 'min-h-14' : 'min-h-[80px]'}`}
                style={{
                  gridRowStart: dayIdx + 2,
                  gridColumnStart: 2,
                  gridColumnEnd: columns.length + 2,
                }}
              >
                <span className="schedule-day-off text-gray-400 font-semibold tracking-[0.2em] uppercase text-sm bg-white/50 px-4 py-1 rounded-full border border-gray-100">
                  {editorial ? 'No classes' : 'Day Off'}
                </span>
              </div>
            );
          }

          // Render normal empty cells for days with events
          return columns.map((col, colIdx) => (
            <div
              key={`${dayIdx}-${colIdx}`}
              className={`rounded-lg border ${
                col.isBreak
                  ? 'bg-gray-100/50 border-dashed border-gray-200/60'
                  : 'bg-white/60 border-dashed border-gray-200/50'
              }`}
              style={{
                gridRowStart: dayIdx + 2,
                gridColumnStart: colIdx + 2,
              }}
            />
          ));
        })}

        {events.map(renderEvent)}
      </div>

      <Modal
        open={!!selectedEvent}
        onClose={() => setSelectedEvent(null)}
        title="Course Details"
      >
        <CourseDetailModal event={selectedEvent} />
      </Modal>
    </div>
  );
};

export default ScheduleGrid;
