// Reqs 28-30: a template's timetables, one per tutorial. Tabs (like the Lectures / Tutorials tabs on an offering's
// page) pick the tutorial; below is the week that tutorial's students get and, folded, each course's slots.
// The host labels the section (a record row or a wizard step), so this has no heading of its own.
import { useId, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import ScheduleGrid from '../ScheduleGrid';
import { SLOT_TYPE_LABELS } from '../../constants/courseOfferings';
import {
  COMPONENTS, meetingsText, toGridEvents, tutorialAsChosen, tutorialName,
} from './templateForm';
import '../ui/RecordTable.css';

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

/** tutorials: [{ number, seatsLeft, courses }]; issues: the template's validation issues (a tutorial with a blocking one is marked). */
export default function TutorialTimetables({ tutorials, issues = [] }) {
  const tabsId = useId();
  const [picked, setPicked] = useState(null);
  const current = tutorials.find((t) => t.number === picked) || tutorials[0];
  const hasProblem = (n) => issues.some((i) => i.blocking && (i.tutorialNumber ?? null) === n);
  const events = current ? toGridEvents(tutorialAsChosen(current)) : [];

  if (!current) return <p className="text-muted">No tutorials yet.</p>;

  // Arrow keys move between the tabs (the usual tablist keyboard pattern).
  const onKeyDown = (e) => {
    const index = tutorials.findIndex((t) => t.number === current.number);
    let next = null;
    if (e.key === 'ArrowRight') next = tutorials[(index + 1) % tutorials.length];
    if (e.key === 'ArrowLeft') next = tutorials[(index - 1 + tutorials.length) % tutorials.length];
    if (e.key === 'Home') [next] = tutorials;
    if (e.key === 'End') next = tutorials[tutorials.length - 1];
    if (!next) return;
    e.preventDefault();
    setPicked(next.number);
    document.getElementById(`${tabsId}-${next.number}`)?.focus();
  };

  return (
    <div className="space-y-4">
      {tutorials.length > 1 && (
        <div role="tablist" aria-label="Tutorials" onKeyDown={onKeyDown} className="flex min-w-0 gap-6 overflow-x-auto overflow-y-hidden border-b border-rule">
          {tutorials.map((t) => {
            const active = t.number === current.number;
            const problem = hasProblem(t.number);
            return (
              <button
                key={t.number}
                id={`${tabsId}-${t.number}`}
                type="button"
                role="tab"
                aria-selected={active}
                aria-controls={`${tabsId}-panel`}
                tabIndex={active ? 0 : -1}
                onClick={() => setPicked(t.number)}
                className={`-mb-px shrink-0 whitespace-nowrap border-b-2 px-0.5 pb-2.5 text-[15px] font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-indigo-600 ${
                  active ? 'border-indigo-600 text-indigo-700' : 'border-transparent text-muted hover:text-ink'
                }`}
              >
                {tutorialName(t.number)}
                {problem && <span className="ml-1.5 text-sm text-maroon">· needs fixing</span>}
              </button>
            );
          })}
        </div>
      )}

      <div id={`${tabsId}-panel`} role={tutorials.length > 1 ? 'tabpanel' : undefined} aria-labelledby={tutorials.length > 1 ? `${tabsId}-${current.number}` : undefined} className="space-y-3">
        {current.seatsLeft != null && (
          <p className="text-sm text-muted">
            <span className="font-semibold tabular-nums text-ink">{current.seatsLeft}</span> seat{current.seatsLeft === 1 ? '' : 's'} left in {tutorialName(current.number)} (the fewest in any of its slots)
          </p>
        )}
        {events.length
          ? <div className="overflow-x-auto border border-rule bg-white"><ScheduleGrid events={events} /></div>
          : <p className="text-muted">No slots yet.</p>}

        {/* The grid already shows every class; the slot list (with instructors) is there when needed. */}
        <details className="group">
          <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-sm font-semibold text-indigo-600 marker:hidden">
            <ChevronRight aria-hidden="true" className="h-4 w-4 transition-transform group-open:rotate-90" />
            Slots by course
          </summary>
          <div className="record-table-surface relative overflow-x-auto">
            <table className="record-table min-w-[44rem] [&_th]:text-start">
              <caption className="sr-only">{tutorialName(current.number)}: each course&apos;s lecture, tutorial and lab</caption>
              <thead>
                <tr>
                  <th scope="col">Course</th>
                  {COMPONENTS.map((t) => <th key={t} scope="col">{SLOT_TYPE_LABELS[t]}</th>)}
                </tr>
              </thead>
              <tbody>
                {current.courses.map(({ course, sections }) => (
                  <tr key={course.id}>
                    <th scope="row" className="min-w-[10rem] !font-normal">
                      <span className="block font-semibold text-ink">{course.code}</span>
                      <span className="block text-sm text-muted">{course.name}</span>
                    </th>
                    {COMPONENTS.map((t) => <td key={t}><SectionCell section={sections?.[t]} /></td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </div>
    </div>
  );
}
