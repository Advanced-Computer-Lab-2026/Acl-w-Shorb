// Reqs 28-30: a template's timetables, one per tutorial. Tabs pick the tutorial; below it are its
// courses with their lecture, tutorial and lab, and the weekly grid students in that tutorial get.
import { useState } from 'react';
import { AlertCircle } from 'lucide-react';
import ScheduleGrid from '../ScheduleGrid';
import { SLOT_TYPE_LABELS } from '../../constants/courseOfferings';
import {
  COMPONENTS, meetingsText, toGridEvents, tutorialAsChosen, tutorialName,
} from './templateForm';

function SectionCell({ section }) {
  if (!section) return <span className="text-gray-400">—</span>;
  return (
    <div>
      <p className="font-semibold text-gray-900">{section.label}</p>
      <p className="text-gray-500">{meetingsText(section)}</p>
      {section.instructor && <p className="text-xs text-gray-500">{section.instructor}</p>}
    </div>
  );
}

const seatsText = (n) => (n == null ? '' : `${n} seat${n === 1 ? '' : 's'} left`);

/**
 * tutorials: [{ number, seatsLeft, courses }]; issues: the template's validation issues (a tutorial
 * with a blocking one is marked); description: the line under the title.
 */
export default function TutorialTimetables({ tutorials, issues = [], description }) {
  const [picked, setPicked] = useState(null);
  const current = tutorials.find((t) => t.number === picked) || tutorials[0];
  const hasProblem = (n) => issues.some((i) => i.blocking && (i.tutorialNumber ?? null) === n);
  const events = toGridEvents(tutorialAsChosen(current));

  return (
    <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm" aria-labelledby="tutorial-timetables">
      <div className="border-b border-gray-100 p-5">
        <h2 id="tutorial-timetables" className="font-semibold text-gray-900">Tutorials and weekly timetables</h2>
        <p className="mt-1 text-sm text-gray-500">{description}</p>
        {tutorials.length > 1 && (
          <div className="mt-4 flex flex-wrap gap-2" role="tablist" aria-label="Tutorials">
            {tutorials.map((t) => {
              const active = t.number === current?.number;
              return (
                <button
                  key={t.number ?? 'none'}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setPicked(t.number)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                    active ? 'border-indigo-600 bg-indigo-50 text-indigo-700' : 'border-gray-200 text-gray-700 hover:bg-gray-50'
                  }`}
                >
                  {hasProblem(t.number) && <AlertCircle className="h-4 w-4 text-red-600" aria-label="Has a problem" />}
                  {tutorialName(t.number)}
                  {t.seatsLeft != null && <span className="font-normal text-gray-500">· {seatsText(t.seatsLeft)}</span>}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {!current ? (
        <p className="py-10 text-center text-sm text-gray-400">No tutorials yet.</p>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[48rem] divide-y divide-gray-200 text-sm">
              <caption className="sr-only">{tutorialName(current.number)}</caption>
              <thead className="whitespace-nowrap bg-gray-50 text-left text-xs font-medium uppercase tracking-wider text-gray-700">
                <tr>
                  <th scope="col" className="py-3 pl-5 pr-4">Course</th>
                  {COMPONENTS.map((t) => <th key={t} scope="col" className="px-4 py-3">{SLOT_TYPE_LABELS[t]}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 bg-white">
                {current.courses.map(({ course, sections }) => (
                  <tr key={course.id} className="align-top">
                    <td className="py-4 pl-5 pr-4">
                      <p className="font-semibold text-gray-900">{course.code}</p>
                      <p className="text-gray-500">{course.name}</p>
                      {course.creditHours != null && <p className="text-xs text-gray-500">{course.creditHours} credit hours</p>}
                    </td>
                    {COMPONENTS.map((t) => <td key={t} className="px-4 py-4"><SectionCell section={sections?.[t]} /></td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="border-t border-gray-100 p-5">
            <h3 className="text-sm font-semibold text-gray-900">
              {tutorialName(current.number)} week
              {current.seatsLeft != null && <span className="font-normal text-gray-500"> · {seatsText(current.seatsLeft)} (the fewest in any of its slots)</span>}
            </h3>
            <div className="mt-3">
              {events.length ? <ScheduleGrid events={events} /> : <p className="py-8 text-center text-sm text-gray-400">No slots yet.</p>}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
