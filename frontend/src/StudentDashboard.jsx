import { useState } from 'react';
import { ArrowDownToLine, CalendarDays, CheckCircle2, CreditCard, List, WalletCards } from 'lucide-react';

const DAYS = [
  { id: 'SAT', label: 'Saturday' },
  { id: 'SUN', label: 'Sunday' },
  { id: 'MON', label: 'Monday' },
  { id: 'TUE', label: 'Tuesday' },
  { id: 'WED', label: 'Wednesday' },
  { id: 'THU', label: 'Thursday' },
  { id: 'FRI', label: 'Friday', dayOff: true },
];

const TIMES = [
  '8:15 – 10:00',
  '10:00 – 11:45',
  '11:45 – 1:30',
  '1:30 – 3:15',
  '3:15 – 5:00',
  '5:00 – 5:30',
];

const EVENTS = [
  { id: 'csen704-lecture', day: 'SAT', slot: 0, code: 'CSEN704', title: 'Advanced Computer Lab', type: 'lecture', time: '8:15 – 10:00', room: 'C7.202' },
  { id: 'math401-lecture', day: 'MON', slot: 1, code: 'MATH401', title: 'Numerical Analysis', type: 'lecture', time: '10:00 – 11:45', room: 'H2.018' },
  { id: 'csee404-lab', day: 'TUE', slot: 3, code: 'CSEE404', title: 'Microprocessors', type: 'lab', time: '1:30 – 3:15', room: 'D4.011' },
];

const ADVISING_TABS = ['My Schedule', 'Request Slot Change', 'Extra Hours Settlement'];

function CourseBlock({ event }) {
  return (
    <div className={`demo-class demo-class--${event.type} student-course-block`}>
      <span className="demo-class__type">{event.type === 'lab' ? 'Lab' : 'Lecture'}</span>
      <strong className="demo-mono">{event.code}</strong>
      <span className="demo-class__name">{event.title}</span>
      <span className="demo-class__meta">{event.time} · {event.room}</span>
    </div>
  );
}

function Schedule({ listView, onViewChange, onDownload }) {
  const eventsForCell = (day, slot) => EVENTS.filter((event) => event.day === day && event.slot === slot);

  return (
    <section className="student-schedule" aria-label="Weekly schedule">
      <div className="student-calendar-toolbar">
        <div className="demo-legend" aria-label="Course types">
          <span><i className="demo-legend__swatch demo-legend__swatch--lecture" />Lecture</span>
          <span><i className="demo-legend__swatch demo-legend__swatch--lab" />Lab</span>
          <span><i className="demo-legend__swatch demo-legend__swatch--off" />Day off</span>
        </div>
        <div className="student-calendar-actions">
          <div className="demo-view-switch" role="group" aria-label="Schedule view">
            <button type="button" aria-pressed={!listView} onClick={() => onViewChange(false)}><CalendarDays size={15} />Calendar</button>
            <button type="button" aria-pressed={listView} onClick={() => onViewChange(true)}><List size={15} />List</button>
          </div>
          <button type="button" className="demo-button demo-button--primary student-download-button" onClick={onDownload}>
            <ArrowDownToLine size={16} aria-hidden="true" />
            Download Schedule
          </button>
        </div>
      </div>
      <div className={`student-calendar ${listView ? 'student-calendar--list' : ''}`}>
        <table className="demo-calendar-table student-calendar-table">
          <caption className="demo-sr-only">Weekly schedule, Saturday through Friday, 8:15 AM to 5:30 PM</caption>
          <thead>
            <tr>
              <th scope="col" className="demo-calendar-time-head">Time</th>
              {DAYS.map((day) => <th scope="col" key={day.id}>{day.label}</th>)}
            </tr>
          </thead>
          <tbody>
            {TIMES.map((time, slot) => (
              <tr key={time}>
                <th scope="row" className="demo-calendar-time">{time}</th>
                {DAYS.filter((day) => !day.dayOff).map((day) => (
                  <td key={day.id}>{eventsForCell(day.id, slot).map((event) => <CourseBlock key={event.id} event={event} />)}</td>
                ))}
                {slot === 0 && <td className="student-day-off" rowSpan={TIMES.length}><span>Day Off</span><small>Friday</small></td>}
              </tr>
            ))}
          </tbody>
        </table>
        <div className="student-agenda">
          {DAYS.map((day) => {
            const dayEvents = EVENTS.filter((event) => event.day === day.id).sort((a, b) => a.slot - b.slot);
            return (
              <section key={day.id} className="student-agenda-day">
                <h3>{day.label}</h3>
                {day.dayOff
                  ? <p className="student-day-off-note">Day Off</p>
                  : dayEvents.length
                    ? dayEvents.map((event) => <CourseBlock key={event.id} event={event} />)
                    : <p>No classes scheduled</p>}
              </section>
            );
          })}
        </div>
      </div>
    </section>
  );
}

function StudentHero() {
  return (
    <section className="student-hero" aria-label="Student summary">
      <div className="student-hero-primary">
        <h1>Youssef Hassan</h1>
        <p>Computer Science · Semester 8</p>
        <dl className="student-hero-facts">
          <div><dt>Student ID</dt><dd className="demo-mono">64-12345</dd></div>
          <div><dt>GPA</dt><dd className="demo-mono">3.42</dd></div>
        </dl>
      </div>
      <div className="student-hero-secondary">
        <div className="student-hero-status">
          <span>Schedule status</span>
          <span className="demo-status demo-status--warning">Ready for Review</span>
        </div>
        <div className="student-hero-advisor">
          <span>Assigned advisor</span>
          <strong>Dr. Karim Hassan</strong>
          <small>Academic Advising · GUC</small>
        </div>
      </div>
    </section>
  );
}

export default function StudentDashboard({ normal = false, notify }) {
  const tabs = normal ? ['My Schedule', 'Schedule Swap'] : ADVISING_TABS;
  const [activeTab, setActiveTab] = useState('My Schedule');
  const [listView, setListView] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState('wallet');
  const [requestSent, setRequestSent] = useState(false);

  return (
    <>
      <StudentHero />
      <nav className="demo-tabs student-tabs" aria-label="Student pages" role="tablist">
        {tabs.map((tab) => (
          <button key={tab} type="button" role="tab" aria-selected={activeTab === tab} onClick={() => setActiveTab(tab)}>
            {tab}
          </button>
        ))}
      </nav>

      {activeTab === 'My Schedule' && (
        <section className="student-tab-panel" role="tabpanel">
          <div className="student-section-heading">
            <div>
              <h2>Fall 2026 · Weekly schedule</h2>
              <p>Saturday–Thursday, 8:15 AM–5:30 PM · Friday off</p>
            </div>
          </div>
          <Schedule listView={listView} onViewChange={setListView} onDownload={() => window.print()} />
        </section>
      )}

      {activeTab === 'Schedule Swap' && normal && (
        <section className="student-tab-panel student-simple-panel" role="tabpanel">
          <h2>Schedule group swaps</h2>
          <p>There are no open swap requests for Group 07 right now. Check again later or review your current schedule.</p>
          <button type="button" className="demo-button" onClick={() => setActiveTab('My Schedule')}>View my schedule</button>
        </section>
      )}

      {activeTab === 'Request Slot Change' && !normal && (
        <section className="student-tab-panel demo-form-section" role="tabpanel">
          <h2>Request a slot change</h2>
          <p>Tell your advisor which course slot you need to change.</p>
          {requestSent ? (
            <div className="demo-feedback" role="status"><CheckCircle2 size={18} />Demo request saved for review. No live request was submitted.</div>
          ) : (
            <form onSubmit={(event) => { event.preventDefault(); setRequestSent(true); }}>
              <label>Course<select defaultValue="CSEN704"><option>CSEN704</option><option>MATH401</option><option>CSEE404</option></select></label>
              <label>Preferred slot<select defaultValue=""><option value="" disabled>Choose an available slot</option><option>Sunday · 1:30 PM · Lecture</option><option>Tuesday · 8:15 AM · Lab</option></select></label>
              <label>Reason<textarea rows="3" placeholder="Share the reason for your request" required /></label>
              <button type="submit" className="demo-button demo-button--primary">Send request</button>
            </form>
          )}
        </section>
      )}

      {activeTab === 'Extra Hours Settlement' && !normal && (
        <section className="student-tab-panel student-settlement" role="tabpanel">
          <div className="student-section-heading">
            <div><h2>Extra hours settlement</h2><p>Choose how to settle your approved additional hours.</p></div>
            <span className="demo-status demo-status--warning">Awaiting payment choice</span>
          </div>
          <div className="demo-fee-layout">
            <div>
              <h3 className="demo-subheading">Itemized fees</h3>
              <div className="demo-fee-list">
                <div><div><strong>Additional lab hours</strong><span>CSEN704 · 2 extra hours</span></div><strong className="demo-mono">EGP 800</strong></div>
                <div><div><strong>Extra course tuition</strong><span>MATH401 · additional tutorial</span></div><strong className="demo-mono">EGP 1,000</strong></div>
                <div className="demo-fee-total"><strong>Total due</strong><strong className="demo-mono">EGP 1,800</strong></div>
              </div>
            </div>
            <aside className="demo-wallet-summary">
              <span>Wallet balance</span>
              <strong className="demo-mono">EGP 2,450</strong>
              <span>Available for this settlement</span>
            </aside>
          </div>
          <div className="demo-payment-choice">
            <h3 className="demo-subheading">Payment choice</h3>
            <div className="demo-payment-methods" role="radiogroup" aria-label="Payment method">
              <label className={paymentMethod === 'wallet' ? 'is-selected' : ''}>
                <input type="radio" name="payment" value="wallet" checked={paymentMethod === 'wallet'} onChange={() => setPaymentMethod('wallet')} />
                <WalletCards size={18} /><span><strong>Pay via wallet</strong><small>EGP 2,450 available</small></span>
              </label>
              <label className={paymentMethod === 'gateway' ? 'is-selected' : ''}>
                <input type="radio" name="payment" value="gateway" checked={paymentMethod === 'gateway'} onChange={() => setPaymentMethod('gateway')} />
                <CreditCard size={18} /><span><strong>Pay via gateway</strong><small>Use a bank card</small></span>
              </label>
            </div>
          </div>
          <div className="demo-payment-actions">
            <button type="button" className="demo-button demo-button--primary" onClick={() => notify(`Demo only — EGP 1,800 was not paid via ${paymentMethod === 'wallet' ? 'wallet' : 'gateway'}.`)}>Pay Now</button>
            <button type="button" className="demo-button" onClick={() => notify('Demo only — payment was deferred to the next installment.')}>Defer to Next Installment</button>
          </div>
        </section>
      )}
    </>
  );
}
