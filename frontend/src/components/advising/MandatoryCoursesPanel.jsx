// Req 63: select the mandatory (failed / unattended) courses first; they use the allowance before other courses.
// Req 64: each course can be sent to the Coordinator for removal by an Advisor in the advising system.
import { useState } from 'react';
import { Check, Clock, Plus } from 'lucide-react';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import ProblemAlert from '../ui/ProblemAlert';
import CreditBudget from './CreditBudget';
import { advisingApi } from '../../api/advisingApi';
import { linkButtonClass } from '../offerings/fieldStyles';
import { hoursLabel, mandatoryReason } from '../../utils/advising';
import { toProblem } from '../../utils/errorMessage';

export default function MandatoryCoursesPanel({ studentId, termId, data, canEdit, canRequestRemoval, onAdded, onRequestRemoval }) {
  const [selected, setSelected] = useState([]);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState(null);
  const { courses, credit, term, mustSelectBeforeOtherCourses } = data;
  const chosen = courses.filter((course) => selected.includes(String(course.courseId)) && course.selectable);
  const chosenHours = chosen.reduce((sum, course) => sum + (course.creditHours || 0), 0);

  const toggle = (id) => {
    setProblem(null);
    setSelected((current) => (current.includes(id) ? current.filter((value) => value !== id) : [...current, id]));
  };

  const add = async () => {
    setSaving(true);
    setProblem(null);
    try {
      const response = await advisingApi.addMandatoryCourses(studentId, chosen.map((course) => course.courseId), termId);
      setSelected([]);
      onAdded(response.message);
    } catch (error) {
      setProblem(toProblem(error, 'The mandatory courses could not be added.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section aria-labelledby="mandatory-courses-title" className="space-y-5 rounded-xl border border-gray-200 bg-white p-5 sm:p-6">
      <div>
        <h3 id="mandatory-courses-title" className="text-lg font-semibold text-gray-900">Mandatory courses</h3>
        <p className="mt-1 text-sm text-gray-500">Failed and unattended courses for {term.name}. They go into the draft before any other course and use the allowance first.</p>
      </div>

      <div>
        <CreditBudget credit={credit} previewHours={chosenHours} />
        {credit.uncoveredHours > 0 && (
          <p className="mt-2 text-sm text-gray-700">
            {hoursLabel(credit.uncoveredHours)} above the allowance {credit.hasBachelorProject ? '(the courses taken with the bachelor project) ' : ''}need approved extra hours before the schedule can be processed.
          </p>
        )}
      </div>

      {courses.length === 0 ? (
        <p role="status" className="rounded-lg border border-dashed border-gray-300 px-5 py-6 text-center text-sm text-gray-600">
          No mandatory courses: the student has no failed or unattended course without an approved removal.
        </p>
      ) : (
        <ul className="divide-y divide-gray-100 border-y border-gray-100" aria-label="Mandatory courses">
          {courses.map((course) => {
            const id = String(course.courseId);
            const checkboxId = `mandatory-${id}`;
            const selectable = canEdit && course.selectable;
            return (
              <li key={id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-start">
                <div className="flex min-w-0 flex-1 gap-3">
                  <input
                    id={checkboxId}
                    type="checkbox"
                    checked={selected.includes(id) && course.selectable}
                    onChange={() => toggle(id)}
                    disabled={!selectable || saving}
                    aria-describedby={`${checkboxId}-why`}
                    className="mt-1 h-4 w-4 shrink-0 rounded border-gray-300 accent-indigo-600 disabled:opacity-40"
                  />
                  <div className="min-w-0">
                    <label htmlFor={checkboxId} className={`block text-sm ${selectable ? 'cursor-pointer' : ''}`}>
                      <span className="font-semibold text-gray-900">{course.code}</span> <span className="text-gray-700">{course.name}</span>
                    </label>
                    <p id={`${checkboxId}-why`} className="mt-1 text-xs text-gray-500">
                      {mandatoryReason(course)}{course.notSelectableReason && !course.inDraft ? ` · ${course.notSelectableReason}` : ''}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-3 pl-7 sm:shrink-0 sm:justify-end sm:pl-0">
                  <span className="text-sm tabular-nums text-gray-700">{course.creditHours} h</span>
                  {course.inDraft && <Badge color="green" icon={Check}>In draft</Badge>}
                  {course.pendingRemoval
                    ? <Badge color="amber" icon={Clock}>Removal pending</Badge>
                    : canRequestRemoval && <button type="button" className={linkButtonClass} onClick={() => onRequestRemoval(course)}>Request removal<span className="sr-only"> of {course.code}</span></button>}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {mustSelectBeforeOtherCourses.length > 0 && (
        <p className="text-sm text-gray-700">
          Add {mustSelectBeforeOtherCourses.join(', ')} before any other course, or request {mustSelectBeforeOtherCourses.length === 1 ? 'its' : 'their'} removal.
        </p>
      )}

      <ProblemAlert problem={problem} />

      {canEdit && courses.some((course) => course.selectable) && (
        <div className="flex flex-col gap-3 border-t border-gray-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-gray-600" aria-live="polite">
            {chosen.length ? `${chosen.length} selected · ${hoursLabel(chosenHours)}` : 'Tick the courses to add to the draft.'}
          </p>
          <Button icon={Plus} onClick={add} disabled={!chosen.length} loading={saving} loadingText="Adding…">
            {chosen.length > 1 ? `Add ${chosen.length} courses to draft` : 'Add to draft'}
          </Button>
        </div>
      )}
    </section>
  );
}
