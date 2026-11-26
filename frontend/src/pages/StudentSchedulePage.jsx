import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { scheduleApi } from '../api/scheduleApi';
import { termApi } from '../api/termApi';
import ScheduleGrid from '../components/ScheduleGrid';
import PrintButton from '../components/PrintButton';
import CalendarSync from '../components/student/CalendarSync';
import BackLink from '../components/ui/BackLink';
import { SCHEDULE_STATES, STUDENT_TYPES } from '../constants/student';
import useAuth from '../context/useAuth';
import useDeadlineStatus from '../hooks/useDeadlineStatus';
import errorMessage from '../utils/errorMessage';
import { entityId } from '../utils/schedule';
import './RecordView.css';
import './StudentSchedulePage.css';

const loadingSchedule = { loading: true, schedule: null, error: '' };

export default function StudentSchedulePage() {
  const { user } = useAuth();
  const [{ loading, schedule, error }, setRequest] = useState(loadingSchedule);
  const [attempt, setAttempt] = useState(0);
  const [filter, setFilter] = useState('');
  const [advisingTerm, setAdvisingTerm] = useState(null);
  const title = useRef(null);
  const scheduleRef = useRef(null);

  useEffect(() => {
    const controller = new AbortController();
    scheduleApi.getMySchedule('', { signal: controller.signal }).then((data) => {
      if (!controller.signal.aborted) setRequest({ loading: false, schedule: data, error: '' });
    }).catch((error) => {
      if (controller.signal.aborted) return;
      const noSchedule = error.response?.status === 404
        && error.response.data?.message === 'No schedule found for this student in the active term.';
      setRequest({
        loading: false,
        schedule: null,
        error: noSchedule ? '' : errorMessage(error, 'The schedule is temporarily unavailable.'),
      });
    });
    return () => controller.abort();
  }, [attempt]);

  const events = schedule?.events ?? [];
  const canRequestSlotChange = user?.studentType === STUDENT_TYPES.ADVISING
    && schedule?.kind === 'advising'
    && schedule.state === SCHEDULE_STATES.READY_FOR_REVIEW
    && events.length > 0;
  const termId = canRequestSlotChange ? entityId(schedule.term) : '';
  const activeTerm = advisingTerm?.id === termId ? advisingTerm.data : null;
  const { isKnown, isPassed, refreshDeadline } = useDeadlineStatus(activeTerm?.advisingClosesAt ?? activeTerm?.advisingDeadline);

  useEffect(() => {
    if (!termId) return;
    let active = true;
    termApi.getById(termId).then((data) => {
      if (!active) return;
      refreshDeadline();
      setAdvisingTerm({ id: termId, data });
    }).catch(() => {
      if (active) setAdvisingTerm(null);
    });
    return () => { active = false; };
  }, [termId, refreshDeadline]);

  const query = filter.trim().toLowerCase();
  const filteredEvents = query ? events.filter(({ courseCode, courseName }) => (
    courseCode?.toLowerCase().includes(query) || courseName?.toLowerCase().includes(query)
  )) : events;

  return (
    <div className="student-schedule-view">
      <div className="mb-3 px-2">
        <BackLink to="/student">Back to dashboard</BackLink>
      </div>
      <div className="record-view">
        <h1 className={error ? 'record-title' : 'sr-only'} ref={title} tabIndex={-1}>
          {error ? 'Couldn’t load your schedule' : 'My schedule'}
        </h1>

        {loading ? (
          <p className="record-status record-muted" role="status">Loading your schedule…</p>
        ) : error ? (
          <div className="record-status">
            <p className="record-error" role="alert">{error}</p>
            <button type="button" className="record-action mt-2" onClick={() => {
              title.current?.focus();
              setRequest(loadingSchedule);
              setAttempt((current) => current + 1);
            }}>
              Try again
            </button>
          </div>
        ) : (
          <section aria-label="Weekly schedule">
            <div className="record-toolbar mb-3">
              {events.length > 0 && (
                <div className="flex flex-wrap items-center gap-3">
                  <label htmlFor="schedule-filter" className="text-sm font-semibold">Filter</label>
                  <input
                    id="schedule-filter"
                    type="search"
                    className="record-control w-56"
                    placeholder="Course code or name"
                    value={filter}
                    onChange={(event) => setFilter(event.target.value)}
                  />
                </div>
              )}
              <div className="ml-auto flex flex-wrap items-start gap-x-5 gap-y-2">
                {canRequestSlotChange && activeTerm?.advisingOpen !== false && isKnown && !isPassed && (
                  <Link className="record-action" to="/student/slot-changes/new?compose=1">Request a slot change</Link>
                )}
                {schedule?.state === SCHEDULE_STATES.PROCESSED ? (
                  <PrintButton targetRef={scheduleRef} documentTitle="My_Weekly_Schedule" />
                ) : events.length > 0 && (
                  <p className="record-muted flex min-h-11 items-center text-sm">Printing is available after your schedule is processed.</p>
                )}
                <CalendarSync />
              </div>
            </div>
            {schedule?.groupNumber != null && (
              <p className="record-muted mb-3 text-sm">
                Study group {schedule.groupNumber}
                {schedule.tutorialNumber != null && ` · Tutorial ${schedule.tutorialNumber} in every course`}
              </p>
            )}
            <div ref={scheduleRef}>
              <h2 className="hidden print:mb-4 print:block print:text-2xl print:font-semibold">My weekly schedule</h2>
              {filteredEvents.length > 0 ? (
                <ScheduleGrid events={filteredEvents} scheduledEvents={events} />
              ) : (
                <p className="record-muted border-t border-[var(--record-rule)] py-4" role="status">
                  {query ? 'No courses match your filter.' : 'No classes are scheduled yet.'}
                </p>
              )}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
