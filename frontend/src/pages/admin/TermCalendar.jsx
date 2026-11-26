import { useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { formatDay } from '../../constants/terms';
import { calendarDays, monthLabel } from './termDashboardDates';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export default function TermCalendar({ month, direction, today, selectedDay, byDay, onMonthChange, onSelect, detailsRef }) {
  const gesture = useRef(null);
  const [tilt, setTilt] = useState(0);
  const events = byDay.get(selectedDay) ?? [];

  function startSwipe(event) {
    if (event.pointerType !== 'touch' || !event.isPrimary) return;
    gesture.current = { id: event.pointerId, x: event.clientX, y: event.clientY, dragging: false };
  }

  function moveSwipe(event) {
    const start = gesture.current;
    if (!start || start.id !== event.pointerId) return;
    const distance = event.clientX - start.x;
    if (!start.dragging && Math.abs(distance) > 8 && Math.abs(distance) > Math.abs(event.clientY - start.y)) {
      start.dragging = true;
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    if (start.dragging) setTilt(Math.max(-12, Math.min(12, distance / 6)));
  }

  function finishSwipe(event) {
    // Taking capture from a touched day releases that child's implicit capture first.
    if (event.type === 'lostpointercapture' && event.target !== event.currentTarget) return;
    const start = gesture.current;
    if (!start || start.id !== event.pointerId) return;
    gesture.current = null;
    setTilt(0);
    const distance = event.clientX - start.x;
    if (event.type === 'pointerup' && start.dragging && Math.abs(distance) >= 42) {
      onMonthChange(distance < 0 ? 1 : -1);
    }
  }

  return (
    <div className="term-calendar" aria-label="Term calendar" role="group">
      <div className="term-calendar-stack">
        <div className="term-calendar-binding" aria-hidden="true">
          <span /><span /><span /><span /><span />
        </div>
        <div className="term-calendar-page">
          <div className="term-calendar-header">
            <button type="button" aria-label="Previous month" onClick={() => onMonthChange(-1)}>
              <ChevronLeft size={18} aria-hidden="true" />
            </button>
            <h3 id="term-calendar-month" aria-live="polite">{monthLabel(month)}</h3>
            <button type="button" aria-label="Next month" onClick={() => onMonthChange(1)}>
              <ChevronRight size={18} aria-hidden="true" />
            </button>
          </div>
          <div
            className="term-calendar-swipe"
            style={{ '--calendar-tilt': `${tilt}deg` }}
            onPointerDown={startSwipe}
            onPointerMove={moveSwipe}
            onPointerUp={finishSwipe}
            onPointerCancel={finishSwipe}
            onLostPointerCapture={finishSwipe}
          >
            <div className="term-calendar-grid" key={month} data-direction={direction} aria-labelledby="term-calendar-month" role="group">
              {WEEKDAYS.map((day) => <span className="term-calendar-weekday" key={day} aria-hidden="true">{day}</span>)}
              {calendarDays(month).map((day, index) => {
                if (!day) return <span key={index} />;
                const dateEvents = byDay.get(day);
                const dayNumber = Number(day.slice(-2));
                const current = day === today ? 'date' : undefined;
                return dateEvents ? (
                  <button
                    key={day}
                    type="button"
                    className="term-calendar-day"
                    aria-current={current}
                    aria-pressed={day === selectedDay}
                    aria-label={`${formatDay(day)}. ${dateEvents.map(({ label }) => label).join(', ')}`}
                    data-kind={dateEvents.some(({ deadline }) => deadline) ? 'deadline' : 'milestone'}
                    onClick={() => onSelect(day)}
                  ><span>{dayNumber}</span></button>
                ) : <span className="term-calendar-day" key={day} aria-current={current}><span>{dayNumber}</span></span>;
              })}
            </div>
          </div>
          <div className="term-calendar-key">
            <span><i className="term-calendar-ring" aria-hidden="true" /> Deadline</span>
            <span><i className="term-calendar-dot" aria-hidden="true" /> Milestone</span>
            <span className="term-calendar-swipe-hint">Swipe to flip</span>
          </div>
        </div>
      </div>
      <div className="term-calendar-details" aria-live="polite" tabIndex={-1} ref={detailsRef}>
        {events.length > 0 ? (
          <>
            <h4><time dateTime={selectedDay}>{formatDay(selectedDay)}</time></h4>
            <ul>
              {events.map(({ label, time, instant }, index) => (
                <li key={index}>
                  <span>{label}</span>
                  {time && <time dateTime={instant.toISOString()}>{time}</time>}
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </div>
    </div>
  );
}
