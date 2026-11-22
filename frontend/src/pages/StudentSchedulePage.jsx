import { useEffect, useRef, useState } from 'react';
import { scheduleApi } from '../api/scheduleApi';
import ScheduleGrid from '../components/ScheduleGrid';
import PrintButton from '../components/PrintButton';
import CalendarSync from '../components/student/CalendarSync';
import errorMessage from '../utils/errorMessage';
import './StudentSchedulePage.css';

export default function StudentSchedulePage() {
  const [schedule, setSchedule] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('');
  const scheduleRef = useRef(null);

  useEffect(() => {
    const controller = new AbortController();

    scheduleApi.getMySchedule('', { signal: controller.signal })
      .then((data) => { if (!controller.signal.aborted) setSchedule(data); })
      .catch((err) => {
        if (!controller.signal.aborted) setError(errorMessage(err, 'Could not load your schedule.'));
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });

    return () => controller.abort();
  }, []);

  const events = schedule?.events ?? [];
  const query = filter.trim().toLowerCase();
  const filteredEvents = query
    ? events.filter(({ courseCode, courseName }) => (
      courseCode?.toLowerCase().includes(query) || courseName?.toLowerCase().includes(query)
    ))
    : events;

  return (
    <div className="student-timetable">
      <header>
        <h1 className="student-timetable-title font-serif font-semibold tracking-tight">My schedule</h1>
        {schedule?.groupNumber != null && (
          <p className="mt-2 text-sm text-muted">
            Study group {schedule.groupNumber}
            {schedule.tutorialNumber != null && ` · Tutorial ${schedule.tutorialNumber} in every course`}
          </p>
        )}
      </header>

      {loading ? (
        <p className="mt-6 text-muted" role="status">Loading your schedule…</p>
      ) : (
        <>
          {error ? (
            <p className="mt-6 text-maroon" role="alert">{error}</p>
          ) : (
            <section className="mt-6" aria-label="Weekly schedule">
              {(events.length > 0 || schedule?.state === 'processed') && (
                <div className="student-timetable-toolbar">
                  {events.length > 0 && (
                    <div className="student-timetable-filter">
                      <label htmlFor="schedule-course-filter">Filter courses</label>
                      <input
                        id="schedule-course-filter"
                        type="search"
                        placeholder="Course code or name"
                        value={filter}
                        onChange={(event) => setFilter(event.target.value)}
                      />
                    </div>
                  )}
                  {schedule.state === 'processed' ? (
                    <PrintButton
                      targetRef={scheduleRef}
                      documentTitle="My_Weekly_Schedule"
                      className="student-timetable-print"
                    />
                  ) : (
                    <p className="text-sm text-muted">Printing is available after your schedule is processed.</p>
                  )}
                </div>
              )}

              <div ref={scheduleRef}>
                <h2 className="hidden print:mb-4 print:block print:text-2xl print:font-semibold">My weekly schedule</h2>
                {filteredEvents.length > 0 ? (
                  <ScheduleGrid editorial events={filteredEvents} scheduledEvents={events} />
                ) : (
                  <p className="student-timetable-message text-muted" role="status">
                    {query ? 'No courses match your filter.' : 'No classes are scheduled yet.'}
                  </p>
                )}
              </div>
            </section>
          )}

          <div className="mt-8">
            <CalendarSync />
          </div>
        </>
      )}
    </div>
  );
}
