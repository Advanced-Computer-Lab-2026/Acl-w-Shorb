import ScheduleGrid from '../ScheduleGrid';

export default function SlotChangeSchedule({ events, highlightedEvent, onEventClick, isEventDisabled }) {
  return (
    <section aria-labelledby="composer-schedule-title" className="min-w-0 rounded-sm border border-rule bg-white">
      <div className="px-4 py-4 sm:px-6">
        <h2 id="composer-schedule-title" className="font-serif text-xl font-semibold text-ink">Assigned schedule</h2>
        {onEventClick && <p className="mt-1 text-sm text-muted">Meetings with pending requests are unavailable.</p>}
      </div>
      <div className="min-w-0 border-t border-rule px-3 py-4">
        {events.length ? (
          <ScheduleGrid compact fitToWidth events={events} highlightedEvent={highlightedEvent} onEventClick={onEventClick} isEventDisabled={isEventDisabled} />
        ) : <p className="py-4 text-sm text-muted">No scheduled meetings are available.</p>}
      </div>
    </section>
  );
}
