// Reqs 28-30: a template's timetables, one per tutorial. A segmented switch picks the tutorial; below it are the
// week that tutorial's students get, and (folded) the slot each course gives them.
import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import ScheduleGrid from '../ScheduleGrid';
import { StatusFilter } from '../requests/RequestList';
import { SLOT_TYPE_LABELS } from '../../constants/courseOfferings';
import {
  COMPONENTS, meetingsText, toGridEvents, tutorialAsChosen, tutorialName,
} from './templateForm';

const th = 'px-3 py-3 text-left text-sm font-semibold text-indigo-600 first:pl-1 last:pr-1';
const td = 'px-3 py-3 align-top first:pl-1 last:pr-1';

function SectionCell({ section }) {
  if (!section) return <span className="text-muted">—</span>;
  return (
    <>
      <span className="block font-semibold text-ink">{section.label}</span>
      <span className="block text-sm text-ink">{meetingsText(section)}</span>
      {section.instructor && <span className="block text-sm text-muted">{section.instructor}</span>}
    </>
  );
}

const seatsText = (n) => (n == null ? '' : `${n} seat${n === 1 ? '' : 's'} left`);

/** tutorials: [{ number, seatsLeft, courses }]; issues: the template's validation issues (a tutorial with a blocking one is marked). */
export default function TutorialTimetables({ tutorials, issues = [] }) {
  const [picked, setPicked] = useState(null);
  const current = tutorials.find((t) => t.number === picked) || tutorials[0];
  const hasProblem = (n) => issues.some((i) => i.blocking && (i.tutorialNumber ?? null) === n);
  const events = current ? toGridEvents(tutorialAsChosen(current)) : [];

  return (
    <section aria-labelledby="tutorial-timetables" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <h2 id="tutorial-timetables" className="font-serif text-2xl font-semibold text-ink">Tutorials</h2>
        {tutorials.length > 1 && (
          <StatusFilter
            label="Tutorial"
            options={tutorials.map((t) => ({ value: String(t.number), label: `${tutorialName(t.number)}${hasProblem(t.number) ? ' (needs fixing)' : ''}` }))}
            value={String(current?.number)}
            onChange={(value) => setPicked(Number(value))}
          />
        )}
      </div>

      {!current ? (
        <p className="border-y border-rule py-4 text-muted">No tutorials yet.</p>
      ) : (
        <>
          <p className="text-muted">
            <span className="font-semibold text-ink">{tutorialName(current.number)}</span>
            {current.seatsLeft != null && ` · ${seatsText(current.seatsLeft)}, the fewest in any of its slots`}
          </p>
          {events.length
            ? <div className="overflow-x-auto border-x border-b border-rule bg-white"><ScheduleGrid events={events} /></div>
            : <p className="border-y border-rule py-4 text-muted">No slots yet.</p>}
          {/* The grid already shows every class; the slot list (with instructors) is there when needed. */}
          <details className="group">
            <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-sm font-semibold text-indigo-600 marker:hidden">
              <ChevronRight aria-hidden="true" className="h-4 w-4 transition-transform group-open:rotate-90" />
              Slot details by course
            </summary>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[44rem] border-t-2 border-indigo-600 text-[15px]">
              <caption className="sr-only">{tutorialName(current.number)}: each course&apos;s lecture, tutorial and lab</caption>
              <thead>
                <tr className="border-b border-[#75818a]">
                  <th scope="col" className={th}>Course</th>
                  {COMPONENTS.map((t) => <th key={t} scope="col" className={th}>{SLOT_TYPE_LABELS[t]}</th>)}
                </tr>
              </thead>
              <tbody>
                {current.courses.map(({ course, sections }) => (
                  <tr key={course.id} className="border-b border-rule">
                    <td className={`${td} min-w-[12rem]`}>
                      <span className="font-semibold text-ink">{course.code}</span> <span className="text-ink">{course.name}</span>
                      {course.creditHours != null && <span className="block text-sm text-muted">{course.creditHours} credit hours</span>}
                    </td>
                    {COMPONENTS.map((t) => <td key={t} className={td}><SectionCell section={sections?.[t]} /></td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </details>
        </>
      )}
    </section>
  );
}
