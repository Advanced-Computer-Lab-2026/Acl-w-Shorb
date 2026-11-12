import { ChevronDown } from 'lucide-react';
import ScheduleGrid from '../ScheduleGrid';

export default function SlotChangeSchedule({ schedule, highlightedCourseCode }) {
  return (
    <details className="group min-w-0 rounded-2xl border border-gray-200 bg-white">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 rounded-2xl px-5 py-5 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 sm:px-6 [&::-webkit-details-marker]:hidden">
        <div>
          <h2 className="text-lg font-semibold text-gray-900">Current schedule</h2>
          <p className="mt-1 text-sm text-gray-500">View your assigned lectures, tutorials, and labs in the weekly grid.</p>
          {highlightedCourseCode && <p className="mt-1 text-sm font-medium text-indigo-700">{highlightedCourseCode} is highlighted. All other courses remain visible.</p>}
        </div>
        <ChevronDown aria-hidden="true" className="h-5 w-5 shrink-0 text-gray-500 transition-transform duration-200 group-open:rotate-180 motion-reduce:transition-none" />
      </summary>
      <div className="min-w-0 border-t border-gray-100 px-5 py-5 sm:px-6">
        {schedule.events?.length ? (
          <div role="region" aria-label="Weekly schedule; scroll horizontally to see all periods" tabIndex={0} className="overflow-x-auto rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500">
            <div className="min-w-[960px]"><ScheduleGrid events={schedule.events} highlightedCourseCode={highlightedCourseCode} /></div>
          </div>
        ) : <p className="py-4 text-sm text-gray-500">No scheduled meetings are available.</p>}
      </div>
    </details>
  );
}
