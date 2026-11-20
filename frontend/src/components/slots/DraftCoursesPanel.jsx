// Req 75-78 entry point on an advising draft: every course in the draft with its assigned lecture, tutorial and
// lab (or "Not assigned"), and a "Manage slots" button that opens ManageSlotsDialog for that course.
import { useState } from 'react';
import { BookOpen, SlidersHorizontal } from 'lucide-react';
import Button from '../ui/Button';
import ManageSlotsDialog from './ManageSlotsDialog';
import { COMPONENT_LABELS, labelFor } from '../../constants/student';
import { meetingLabel, sectionLabel } from '../../utils/slotChanges';

const COMPONENTS = ['lecture', 'tutorial', 'lab'];

// Components to show: the ones the course needs, plus any that is assigned anyway.
const componentsOf = (item) => COMPONENTS.filter((type) => item.requiredComponents?.includes(type) || item.sections?.[type]);

export default function DraftCoursesPanel({ schedule, onChanged }) {
  const [openItem, setOpenItem] = useState(null);
  const items = (schedule.items || []).filter((item) => item.state !== 'revoked');

  return (
    <section aria-labelledby="draft-courses-title" className="space-y-4 rounded-xl border border-gray-200 bg-white p-5 sm:p-6">
      <div>
        <h3 id="draft-courses-title" className="text-lg font-semibold text-gray-900">Courses in this draft</h3>
        <p className="mt-1 text-sm text-gray-500">Assign, change or remove each course&apos;s lecture, tutorial and lab slots. Seats and clashes are checked when you save.</p>
      </div>

      {items.length ? (
        <ul className="divide-y divide-gray-100">
          {items.map((item) => (
            <li key={item.id} className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex min-w-0 gap-3">
                <BookOpen aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-indigo-600" />
                <div className="min-w-0">
                  <p className="font-semibold text-gray-900">{item.courseCode} <span className="font-normal text-gray-700">{item.courseName}</span></p>
                  <p className="text-xs text-gray-500">{item.creditHours} credit hours</p>
                  <dl className="mt-2 space-y-1 text-sm">
                    {componentsOf(item).map((type) => {
                      const section = item.sections?.[type];
                      return (
                        <div key={type} className="flex flex-wrap gap-x-2">
                          <dt className="w-16 shrink-0 text-gray-500">{labelFor(COMPONENT_LABELS, type)}</dt>
                          <dd className={section ? 'text-gray-800' : 'font-medium text-amber-700'}>
                            {section ? `${sectionLabel(section)} · ${(section.meetings || []).map(meetingLabel).join(', ')}` : 'Not assigned'}
                          </dd>
                        </div>
                      );
                    })}
                  </dl>
                </div>
              </div>
              <Button size="sm" variant="secondary" icon={SlidersHorizontal} onClick={() => setOpenItem(item)} aria-label={`Manage slots for ${item.courseCode}`}>
                Manage slots
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p role="status" className="rounded-lg border border-dashed border-gray-300 px-5 py-8 text-center text-sm text-gray-500">
          No courses in this draft yet. Add the student&apos;s courses first, then assign their slots here.
        </p>
      )}

      {openItem && (
        <ManageSlotsDialog
          key={openItem.id}
          scheduleId={schedule.scheduleId}
          item={openItem}
          onClose={() => setOpenItem(null)}
          onChanged={onChanged}
        />
      )}
    </section>
  );
}
