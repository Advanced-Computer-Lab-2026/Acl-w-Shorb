import { useRef, useState } from 'react';
import { minuteToTime } from '../../utils/schedulingPreferences';
import { timelinePosition } from '../../utils/studentDay';
import PaperPlaneArtwork from '../PaperPlaneArtwork';
import usePlaneFlight from './usePlaneFlight';

export default function DayTimeline({ day, preview }) {
  const rail = useRef(null);
  const drag = useRef(null);
  const [dragging, setDragging] = useState(false);
  const [previewMinute, setPreviewMinute] = useState(null);
  const { start, end } = day.bounds;
  const clampMinute = minute => Math.max(start, Math.min(end, minute));
  const planeMinute = clampMinute(previewMinute ?? day.now);
  const progress = timelinePosition(planeMinute, day.bounds);
  const planeRef = usePlaneFlight(rail, progress, timelinePosition(day.now, day.bounds), dragging);
  const displayMinute = Math.floor(planeMinute);
  const current = previewMinute === null ? day.active || day.upcoming
    : day.sessions.find(session => session.start >= displayMinute);
  const title = current?.name || (day.sessions.length ? '' : 'No classes today');
  const stops = day.sessions.map(session => timelinePosition(session.start, day.bounds));
  const spans = stops.map((position, index) => (stops[index + 1] ?? 100) - position);
  // Crowded stops still use their actual positions. Their labels wrap below the rail.
  const compact = spans.some(span => span < 10);

  function movePlane(clientX, grabOffset) {
    const { left, width } = rail.current.getBoundingClientRect();
    const fraction = (clientX - grabOffset - left) / width;
    const minute = clampMinute(start + fraction * (end - start));
    setPreviewMinute(minute);
  }

  function startDrag(event) {
    if (event.button !== 0 || drag.current) return;
    const plane = event.currentTarget;
    const rect = rail.current.getBoundingClientRect();
    const flightBase = parseFloat(plane.style.getPropertyValue('--flight-base'));
    const base = Number.isFinite(flightBase) ? flightBase : progress * rect.width / 100;
    const grabOffset = event.clientX - (rect.left + base);
    drag.current = { pointerId: event.pointerId, grabOffset };
    plane.setPointerCapture(event.pointerId);
    setDragging(true);
    movePlane(event.clientX, grabOffset);
  }

  function endDrag(event) {
    if (drag.current?.pointerId !== event.pointerId) return;
    drag.current = null;
    setDragging(false);
    setPreviewMinute(null);
  }

  function previewWithKeys(event) {
    if (drag.current) return;
    const minuteByKey = {
      ArrowLeft: displayMinute - 15,
      ArrowDown: displayMinute - 15,
      ArrowRight: displayMinute + 15,
      ArrowUp: displayMinute + 15,
      Home: start,
      End: end,
      Escape: null,
    };
    if (!Object.hasOwn(minuteByKey, event.key)) return;
    event.preventDefault();
    const minute = minuteByKey[event.key];
    setPreviewMinute(minute === null ? null : clampMinute(minute));
  }

  return (
    <>
      <div className="student-day-summary" aria-live="polite" aria-atomic="true">
        {preview && <p className="record-muted text-sm">Provisional timetable</p>}
        <h2>{title}</h2>
        {current && <p className="student-day-detail">{current.room || 'Room to be confirmed'}</p>}
      </div>
      <div className="student-day-timeline" ref={rail}>
        {day.sessions.length > 0 && (
          <ol className={'student-day-track' + (compact ? ' is-compact' : '')}
            aria-label="Class timeline" style={{ '--first-stop': `${stops[0]}%` }}>
            {day.sessions.map((session, index) => (
              <li className={'student-day-stop' + (session === current ? ' is-current' : '')}
                key={session.key} style={{ '--position': `${stops[index]}%`, '--span': `${spans[index]}%` }}>
                <span className="student-day-stop-time">{minuteToTime(session.start)}</span>
                <span className="student-day-stop-name">{session.name}</span>
              </li>
            ))}
          </ol>
        )}
        {day.sessions.length > 0 && (
          <div className={'student-day-plane' + (dragging ? ' is-dragging' : '')}
            ref={planeRef} style={{ '--progress': `${progress}%` }}
            role="slider" tabIndex={0} aria-label="Schedule preview"
            aria-description="Drag or use the arrow keys to preview upcoming classes. Press Escape to return to the current time."
            title="Drag to preview upcoming classes"
            aria-valuemin={start} aria-valuemax={end} aria-valuenow={displayMinute}
            aria-valuetext={`${minuteToTime(previewMinute === null ? day.now : displayMinute)} · ${title}`}
            onPointerDown={startDrag}
            onPointerMove={event => {
              if (drag.current?.pointerId === event.pointerId) movePlane(event.clientX, drag.current.grabOffset);
            }}
            onPointerUp={endDrag} onPointerCancel={endDrag} onLostPointerCapture={endDrag}
            onKeyDown={previewWithKeys} onBlur={() => { if (!drag.current) setPreviewMinute(null); }}>
            <svg aria-hidden="true" viewBox="-42 -30 116 56" stroke="currentColor" strokeWidth="3" strokeLinejoin="round">
              <PaperPlaneArtwork />
            </svg>
          </div>
        )}
      </div>
    </>
  );
}
