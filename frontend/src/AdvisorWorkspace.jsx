import { useState } from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';

const DAYS = [
  { id: 'SAT', label: 'Saturday' },
  { id: 'SUN', label: 'Sunday' },
  { id: 'MON', label: 'Monday' },
  { id: 'TUE', label: 'Tuesday' },
  { id: 'WED', label: 'Wednesday' },
  { id: 'THU', label: 'Thursday' },
];

const TIME_SLOTS = [
  '8:15 – 10:00',
  '10:00 – 11:45',
  '11:45 – 1:30',
  '1:30 – 3:15',
  '3:15 – 5:00',
  '5:00 – 5:30',
];

const SCHEDULE_EVENTS = [
  { id: 'csen-lecture', day: 'SAT', slot: 0, code: 'CSEN704', title: 'Advanced Computer Lab', type: 'lecture', time: '8:15 – 10:00', room: 'C7.202' },
  { id: 'math-lecture', day: 'TUE', slot: 1, code: 'MATH401', title: 'Numerical Analysis', type: 'lecture', time: '10:00 – 11:45', room: 'H2.018' },
  { id: 'csen-lab', day: 'TUE', slot: 1, code: 'CSEN704', title: 'Advanced Computer Lab', type: 'lab', time: '10:30 – 12:15', room: 'C4.016' },
  { id: 'csee-tutorial', day: 'WED', slot: 3, code: 'CSEE404', title: 'Microprocessors', type: 'tutorial', time: '1:30 – 3:15', room: 'D4.011' },
];

const TYPE_LABELS = { lecture: 'Lecture', tutorial: 'Tutorial', lab: 'Lab' };

function CourseBlock({ event }) {
  return (
    <div className={`demo-class demo-class--${event.type}`}>
      <span className="demo-class__type">{TYPE_LABELS[event.type]}</span>
      <strong className="demo-mono">{event.code}</strong>
      <span className="demo-class__name">{event.title}</span>
      <span className="demo-class__meta">{event.time} · {event.room}</span>
    </div>
  );
}

function ScheduleTable({ events }) {
  return (
    <>
      <div className="advisor-timetable-wrap">
        <table className="advisor-timetable">
          <caption className="demo-sr-only">Weekly timetable from Saturday through Thursday</caption>
          <thead>
            <tr>
              <th scope="col">Time</th>
              {DAYS.map((day) => <th scope="col" key={day.id}>{day.label.slice(0, 3)}</th>)}
            </tr>
          </thead>
          <tbody>
            {TIME_SLOTS.map((time, slot) => (
              <tr key={time}>
                <th scope="row">{time}</th>
                {DAYS.map((day) => (
                  <td key={day.id}>
                    <div className="advisor-timetable-events">
                      {events.filter((event) => event.day === day.id && event.slot === slot)
                        .map((event) => <CourseBlock key={event.id} event={event} />)}
                    </div>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="advisor-agenda" aria-label="Weekly timetable by day">
        {DAYS.map((day) => {
          const dayEvents = events.filter((event) => event.day === day.id).sort((a, b) => a.slot - b.slot);
          return (
            <section key={day.id} className="advisor-agenda-day">
              <h3>{day.label}</h3>
              {dayEvents.length
                ? dayEvents.map((event) => <CourseBlock key={event.id} event={event} />)
                : <p>No courses scheduled</p>}
            </section>
          );
        })}
      </div>
    </>
  );
}

function ContextSection({ title, children }) {
  return (
    <section className="advisor-context-section">
      <h3>{title}</h3>
      {children}
    </section>
  );
}

export default function AdvisorWorkspace({ notify }) {
  const [clashResolved, setClashResolved] = useState(false);
  const [ready, setReady] = useState(false);
  const events = clashResolved
    ? SCHEDULE_EVENTS.map((event) => event.id === 'csen-lab'
      ? { ...event, day: 'MON', slot: 3, time: '1:30 – 3:15' }
      : event)
    : SCHEDULE_EVENTS;

  return (
    <section className="advisor-workspace" aria-label="Advisor schedule builder">
      <aside className="advisor-context">
        <div className="advisor-context-heading">
          <h1>Student Context</h1>
          <p>Academic details shaping the Fall 2026 schedule.</p>
        </div>
        <div className="advisor-student">
          <div>
            <h2>Youssef Hassan</h2>
            <span className="demo-mono">64-12345</span>
          </div>
        </div>

        <div className="advisor-context-sections">
          <ContextSection title="Advising reason">
            <p>Credit-hour overload · Fall 2026</p>
          </ContextSection>
          <ContextSection title="Bachelor project eligibility">
            <div className="advisor-eligibility">
              <span className="demo-status demo-status--success">Eligible</span>
              <span>2 prerequisites complete</span>
            </div>
          </ContextSection>
          <ContextSection title="Ranked preferences">
            <ol>
              <li>Keep Thursday free</li>
              <li>Morning lectures</li>
              <li>Group 03 preferred</li>
            </ol>
          </ContextSection>
          <ContextSection title="Mandatory failed / unattended courses">
            <ul className="advisor-mandatory-list">
              <li><strong className="demo-mono">CSEN704</strong><span>Failed · repeat required</span></li>
              <li><strong className="demo-mono">MATH401</strong><span>Unattended · must retake</span></li>
            </ul>
          </ContextSection>
        </div>
      </aside>

      <div className="advisor-builder">
        <header className="advisor-builder-heading">
          <div>
            <h2>Weekly timetable</h2>
            <p>Saturday–Thursday · 8:15 AM–5:30 PM</p>
          </div>
          <span>Fall 2026</span>
        </header>

        <section className="advisor-credit" aria-labelledby="advisor-credit-title">
          <div className="advisor-credit-heading">
            <h3 id="advisor-credit-title">Credit-hour progress</h3>
            <strong className="demo-mono">24 / 30 hrs</strong>
          </div>
          <div
            className="advisor-credit-track"
            role="progressbar"
            aria-label="Selected credit hours"
            aria-valuemin="0"
            aria-valuemax="30"
            aria-valuenow="24"
          >
            <span />
          </div>
          <div className="advisor-credit-totals">
            <span>Selected <strong className="demo-mono">24 hrs</strong></span>
            <span>Allowed <strong className="demo-mono">30 hrs</strong></span>
            <span>Remaining <strong className="demo-mono">6 hrs</strong></span>
          </div>
        </section>

        {clashResolved ? (
          <div className="advisor-alert advisor-alert--success" role="status">
            <CheckCircle2 size={18} aria-hidden="true" />
            <p><strong>Clash resolved.</strong> CSEN704 Lab moved to Monday at 1:30 PM.</p>
          </div>
        ) : (
          <div className="advisor-alert advisor-alert--danger" role="alert">
            <AlertTriangle size={18} aria-hidden="true" />
            <p><strong>Timetable clash.</strong> Tuesday 10:30 AM between CSEN704 Lab and MATH401 Lecture — choose another slot.</p>
            <button type="button" onClick={() => setClashResolved(true)}>Move CSEN704 Lab</button>
          </div>
        )}

        <ScheduleTable events={events} />

        <footer className="advisor-builder-footer">
          <button type="button" className="demo-button" onClick={() => notify('Draft saved in this demo only.')}>
            Save Draft
          </button>
          <button
            type="button"
            className="demo-button demo-button--primary"
            disabled={!clashResolved || ready}
            onClick={() => {
              setReady(true);
              notify('Schedule marked ready for student review in this demo.');
            }}
          >
            {ready ? 'Ready for Review' : 'Mark Ready for Review'}
          </button>
        </footer>
      </div>
    </section>
  );
}
