import ScheduleGrid from '../ScheduleGrid';

export default function SlotChangeSchedule({ schedule, highlightedCourseCode }) {
  return (
    <section aria-labelledby="composer-schedule-title" className="min-w-0 rounded-2xl border border-gray-200 bg-white lg:sticky lg:top-24">
      <div className="px-5 py-4">
        <div>
          <h2 id="composer-schedule-title" className="text-lg font-semibold text-gray-900">Current schedule</h2>
          <p className="mt-1 text-sm text-gray-500">View your assigned lectures, tutorials, and labs in the weekly grid.</p>
          {highlightedCourseCode && <p className="mt-1 text-sm font-medium text-indigo-700">{highlightedCourseCode} is highlighted. All other courses remain visible.</p>}
        </div>
      </div>
      <div className="min-w-0 border-t border-gray-100 px-5 py-5 sm:px-6">
        {schedule.events?.length ? (
          <div role="region" aria-label="Weekly schedule; scroll horizontally to see all periods" tabIndex={0} className="overflow-x-auto rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500">
            <div className="min-w-[960px]"><ScheduleGrid compact events={schedule.events} highlightedCourseCode={highlightedCourseCode} /></div>
          </div>
        ) : <p className="py-4 text-sm text-gray-500">No scheduled meetings are available.</p>}
      </div>
    </section>
  );
}
