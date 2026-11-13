import ScheduleGrid from '../ScheduleGrid';

export default function SlotChangeSchedule({ events, highlightedEvent, onEventClick, isEventDisabled }) {
  return (
    <section aria-labelledby="composer-schedule-title" className="min-w-0 rounded-2xl border border-gray-200 bg-white">
      <div className="px-5 py-4">
        <div>
          <h2 id="composer-schedule-title" className="text-lg font-semibold text-gray-900">Current schedule</h2>
          <p className="mt-1 text-sm text-gray-500">Select an assigned lecture, tutorial, or lab to fill the request form. Slots with a pending request are unavailable.</p>
          {highlightedEvent && <p role="status" className="mt-1 text-sm font-medium text-indigo-700">{highlightedEvent.courseCode} · {highlightedEvent.type} · {highlightedEvent.day} {highlightedEvent.startTime}–{highlightedEvent.endTime} is selected.</p>}
        </div>
      </div>
      <div className="min-w-0 border-t border-gray-100 px-3 py-5">
        {events.length ? (
          <ScheduleGrid compact fitToWidth simplifiedSlots events={events} highlightedEvent={highlightedEvent} onEventClick={onEventClick} isEventDisabled={isEventDisabled} />
        ) : <p className="py-4 text-sm text-gray-500">No scheduled meetings are available.</p>}
      </div>
    </section>
  );
}
