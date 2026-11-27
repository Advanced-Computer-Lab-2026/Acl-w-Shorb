import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { formatDay } from '../../constants/terms';
import TermCalendar from '../../pages/admin/TermCalendar';
import { shiftMonth, termDashboardDates } from '../../pages/admin/termDashboardDates';

function CurrentTerm({ term, heading: Heading, advisingOnly, deadlineAside }) {
  const [now, setNow] = useState(() => new Date());
  const { today, start, end, byDay, nextDeadline, advisingDeadline } = termDashboardDates(term, now, { advisingOnly });
  const [calendar, setCalendar] = useState(() => ({ month: today.slice(0, 7), selectedDay: byDay.has(today) ? today : null }));
  const detailsRef = useRef(null);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(timer);
  }, []);

  function openDate(day, jumpToCalendar = false) {
    const month = day.slice(0, 7);
    setCalendar((previous) => ({
      month,
      selectedDay: day,
      direction: month < previous.month ? 'back' : 'next',
    }));
    if (jumpToCalendar) {
      const details = detailsRef.current;
      details?.closest('.term-calendar')?.scrollIntoView({ block: 'nearest' });
      details?.focus({ preventScroll: true });
    }
  }

  function changeMonth(offset) {
    setCalendar(({ month }) => ({
      month: shiftMonth(month, offset),
      selectedDay: null,
      direction: offset < 0 ? 'back' : 'next',
    }));
  }

  const displayedDeadline = advisingOnly ? advisingDeadline : nextDeadline;

  return (
    <>
      <section className="current-term" aria-labelledby="current-term-title">
        <div className="current-term-summary">
          <Heading className="record-heading" id="current-term-title">Current Term</Heading>
          <h3 className="current-term-name">{term.name}</h3>
          <p className="current-term-range">
            <time dateTime={start}>{formatDay(start)}</time>
            {' – '}
            <time dateTime={end}>{formatDay(end)}</time>
          </p>
          <div className="current-term-deadline" data-with-aside={deadlineAside ? '' : undefined}>
            <div className="current-term-deadline-copy">
              <h4>{advisingOnly ? 'Advising window' : 'Next deadline'}</h4>
              {displayedDeadline ? (
                <>
                  <button type="button" onClick={() => openDate(displayedDeadline.day, true)}>
                    {advisingOnly ? (now > displayedDeadline.instant ? 'Closed' : 'Closes') : displayedDeadline.label}
                    <ArrowUpRight size={16} aria-hidden="true" />
                  </button>
                  <p>
                    <time dateTime={displayedDeadline.instant?.toISOString() ?? displayedDeadline.day}>
                      {formatDay(displayedDeadline.day)}{displayedDeadline.time && ` · ${displayedDeadline.time}`}
                    </time>
                  </p>
                </>
              ) : <p>{advisingOnly ? 'No advising deadline is available.' : 'No upcoming deadlines this term.'}</p>}
            </div>
            {deadlineAside}
          </div>
        </div>
        <TermCalendar
          {...calendar}
          today={today}
          byDay={byDay}
          onMonthChange={changeMonth}
          onSelect={openDate}
          detailsRef={detailsRef}
        />
      </section>
    </>
  );
}

export default function CurrentTermPanel({ term, loading, error, retry, heading: Heading = 'h1', advisingOnly = false, deadlineAside }) {
  if (loading) return <p className="record-status record-muted" role="status">Loading the current term…</p>;
  if (error) {
    return (
      <div className="record-status">
        <p className="record-error" role="alert">{error}</p>
        <button type="button" className="record-action" onClick={retry}>Try again</button>
      </div>
    );
  }
  if (term) return <CurrentTerm key={term._id} term={term} heading={Heading} advisingOnly={advisingOnly} deadlineAside={deadlineAside} />;
  return (
    <section className="current-term" aria-labelledby="current-term-title">
      <div className="current-term-summary">
        <Heading className="record-heading" id="current-term-title">Current Term</Heading>
        <p className="record-muted">There is no current academic term.</p>
      </div>
    </section>
  );
}
