import { useLayoutEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { formatDay } from '../../constants/terms';
import { calendarDays, monthLabel, shiftMonth } from './termDashboardDates';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function copyPage(page) {
  const copy = page.cloneNode(true);
  copy.inert = true;
  copy.setAttribute('aria-hidden', 'true');
  copy.querySelectorAll('[id]').forEach(node => node.removeAttribute('id'));
  copy.classList.add('term-calendar-copy');
  return copy;
}

export default function TermCalendar({ month, today, selectedDay, byDay, onMonthChange, onSelect, onClose }) {
  const gesture = useRef(null);
  const [tilt, setTilt] = useState(0);
  const events = byDay.get(selectedDay) ?? [];
  const currentMonth = today.slice(0, 7);

  const page = useRef(null);
  const popup = useRef(null);
  const turn = useRef(null);
  const suppressClick = useRef(false);

  useLayoutEffect(() => {
    const pending = turn.current;
    if (!pending) return;
    turn.current = null;
    const { outgoing, backwards } = pending;
    const incoming = backwards ? copyPage(page.current) : null;
    if (incoming) outgoing.after(incoming);
    const flat = 'perspective(850px) rotateX(0deg)';
    const raised = 'perspective(850px) rotateX(89deg)';
    const moving = incoming ?? outgoing;
    const flip = moving.animate({ transform: backwards ? [raised, flat] : [flat, raised] },
      { duration: 360, easing: 'ease-in-out' });
    flip.onfinish = () => {
      incoming?.remove();
      outgoing.remove();
    };
  }, [month]);

  function turnPage(destination) {
    if (destination === month) return;
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      turn.current?.outgoing.remove();
      const outgoing = copyPage(page.current);
      // Put newer sheets underneath the ones still turning.
      page.current.after(outgoing);
      turn.current = { outgoing, backwards: destination < month };
    }
    onMonthChange(destination);
  }

  useLayoutEffect(() => {
    const box = popup.current;
    const anchor = page.current.querySelector('[aria-expanded="true"]');
    if (!box || !anchor) return;
    anchor.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    box.showPopover();
    function place() {
      const rect = anchor.getBoundingClientRect();
      const { width, height } = box.getBoundingClientRect();
      const x = rect.left + (rect.width - width) / 2;
      const below = rect.bottom + 6;
      box.style.left = Math.max(8, Math.min(x, document.documentElement.clientWidth - width - 8)) + 'px';
      box.style.top = Math.max(8, below + height <= window.innerHeight - 8 ? below : rect.top - height - 6) + 'px';
    }
    function outside(event) {
      if (!box.contains(event.target) && !anchor.contains(event.target)) onClose(false);
    }
    function escape(event) {
      if (event.key === 'Escape') { event.preventDefault(); onClose(true); }
    }
    place();
    box.querySelector('button').focus({ preventScroll: true });
    const observer = new ResizeObserver(place);
    observer.observe(box);
    observer.observe(page.current);
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      observer.disconnect();
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [selectedDay, onClose]);

  function startSwipe(event) {
    suppressClick.current = false;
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
    suppressClick.current = start.dragging;
    setTilt(0);
    const distance = event.clientX - start.x;
    if (event.type === 'pointerup' && start.dragging && Math.abs(distance) >= 42) {
      turnPage(shiftMonth(month, distance < 0 ? 1 : -1));
    }
  }

  return (
    <div className="term-calendar" aria-label="Term calendar" role="group">
      <div className="term-calendar-stack">
        <div className="term-calendar-controls">
            <button type="button" aria-label="Previous month" onClick={() => turnPage(shiftMonth(month, -1))}>
              <ChevronLeft size={18} aria-hidden="true" />
            </button>
            <button type="button" aria-label="Next month" onClick={() => turnPage(shiftMonth(month, 1))}>
              <ChevronRight size={18} aria-hidden="true" />
            </button>
        </div>
        <div className="term-calendar-binding" aria-hidden="true">
          <span /><span /><span /><span /><span />
        </div>
        <div className="term-calendar-page" ref={page}>
          <div className="term-calendar-header">
            <h3 id="term-calendar-month" aria-live="polite">{monthLabel(month)}</h3>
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
            <div className="term-calendar-grid" key={month} aria-labelledby="term-calendar-month" role="group">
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
                    aria-haspopup="dialog"
                    aria-expanded={day === selectedDay}
                    aria-label={`${formatDay(day)}. ${dateEvents.map(({ label }) => label).join(', ')}`}
                    data-deadline={dateEvents.some(({ deadline }) => deadline) || undefined}
                    data-milestone={dateEvents.some(({ deadline }) => !deadline) || undefined}
                    onClick={event => {
                      if (event.detail && suppressClick.current) return;
                      if (day === selectedDay) onClose(true);
                      else onSelect(day, event.currentTarget);
                    }}
                  ><span>{dayNumber}</span></button>
                ) : <span className="term-calendar-day" key={day} aria-current={current}><span>{dayNumber}</span></span>;
              })}
            </div>
          </div>
          <div className="term-calendar-key">
            <span><i className="term-calendar-ring" aria-hidden="true" /> Deadline</span>
            <span><i className="term-calendar-line" aria-hidden="true" /> Milestone</span>
            <span className="term-calendar-swipe-hint">Swipe to flip</span>
          </div>
        </div>
      </div>
      <button type="button" className="term-calendar-return" aria-disabled={month === currentMonth}
        onClick={() => turnPage(currentMonth)}>
        Back to this month
      </button>
      {events.length > 0 && (
        <div ref={popup} popover="manual" className="term-calendar-popup" role="dialog" aria-labelledby="term-popup-date">
          <button type="button" aria-label="Close date details" onClick={() => onClose(true)}><X size={16} /></button>
          <h4 id="term-popup-date"><time dateTime={selectedDay}>{formatDay(selectedDay)}</time></h4>
          <ul>{events.map(({ label, time, instant }, index) => (
            <li key={index}>{label}{time && <> · <time dateTime={instant.toISOString()}>{time}</time></>}</li>
          ))}</ul>
        </div>
      )}
    </div>
  );
}
