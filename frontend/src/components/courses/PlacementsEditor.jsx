// Rows of "major + recommended semester" for the course form. Display only: values come from useCourseForm().
import { Plus, X } from 'lucide-react';
import { SelectField } from '../ui/FormFields';
import { MAJOR_LABELS, SEMESTERS, toOptions } from '../../constants/courses';

const MAJOR_OPTIONS = toOptions(MAJOR_LABELS);
const SEMESTER_OPTIONS = SEMESTERS.map((s) => ({ value: String(s), label: `Semester ${s}` }));

export default function PlacementsEditor({ placements, error, onChange, onAdd, onRemove }) {
  // CS and DMET can each appear once; "All majors" already covers both.
  const canAdd = placements.length < 2 && !placements.some((p) => p.major === 'ALL');

  return (
    <fieldset className="space-y-3">
      <legend className="text-sm font-semibold text-gray-700">Taught in</legend>
      <p className="text-sm text-gray-500">Each major and the semester the course is recommended in. Choose All majors for common courses.</p>
      {placements.map((p, i) => (
        <div key={i} className="flex items-end gap-3">
          <div className="flex-1">
            <SelectField label={`Major ${i + 1}`} value={p.major} onChange={(v) => onChange(i, 'major', v)} options={MAJOR_OPTIONS} placeholder="Choose a major" />
          </div>
          <div className="flex-1">
            <SelectField label="Semester" value={p.semester} onChange={(v) => onChange(i, 'semester', v)} options={SEMESTER_OPTIONS} placeholder="Choose a semester" />
          </div>
          {placements.length > 1 && (
            <button
              type="button"
              onClick={() => onRemove(i)}
              aria-label={`Remove major ${i + 1}`}
              className="mb-1.5 p-2 rounded-lg text-gray-400 hover:bg-red-50 hover:text-red-600 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>
      ))}
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      {canAdd && (
        <button type="button" onClick={onAdd} className="inline-flex items-center gap-1 text-sm font-medium text-indigo-600 hover:text-indigo-500 transition-colors">
          <Plus className="w-4 h-4" />
          Add another major
        </button>
      )}
    </fieldset>
  );
}
