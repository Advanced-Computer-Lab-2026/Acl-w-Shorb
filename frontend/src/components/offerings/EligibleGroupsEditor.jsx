// Req 22, 25: the major / semester groups an offering is for, e.g. "CS sem 5". ALL = every major.
import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { ELIGIBLE_MAJORS, SEMESTERS, groupLabel } from '../../constants/courseOfferings';
import { inputClass, labelClass } from './fieldStyles';

const sortGroups = (list) => [...list].sort((a, b) => a.major.localeCompare(b.major) || a.semester - b.semester);

export default function EligibleGroupsEditor({ value, onChange, disabled }) {
  const [major, setMajor] = useState('CS');
  const [semester, setSemester] = useState('1');
  const exists = value.some((g) => g.major === major && g.semester === Number(semester));

  const add = () => {
    if (exists) return;
    onChange(sortGroups([...value, { major, semester: Number(semester) }]));
  };
  const remove = (g) => onChange(value.filter((x) => x !== g));

  return (
    <fieldset className="space-y-3" disabled={disabled}>
      <legend className={labelClass}>Eligible major / semester groups</legend>

      {value.length === 0 ? (
        <p className="rounded-xl border border-dashed border-gray-200 px-4 py-3 text-sm text-gray-500">No groups yet. Add the majors and semesters this offering is for.</p>
      ) : (
        <ul className="flex flex-wrap gap-2" aria-label="Eligible groups">
          {value.map((g) => (
            <li key={`${g.major}-${g.semester}`} className="inline-flex items-center gap-1 rounded-full bg-indigo-50 py-1 pl-3 pr-1 text-sm font-semibold text-indigo-700 ring-1 ring-inset ring-indigo-200">
              {groupLabel(g)}
              <button
                type="button"
                onClick={() => remove(g)}
                aria-label={`Remove ${groupLabel(g)}`}
                className="rounded-full p-1 text-indigo-400 transition-colors hover:bg-indigo-100 hover:text-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-[9rem] flex-1 space-y-1 sm:flex-none">
          <span className="text-xs font-medium text-gray-500">Major</span>
          <select value={major} onChange={(e) => setMajor(e.target.value)} className={inputClass()}>
            {ELIGIBLE_MAJORS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
          </select>
        </label>
        <label className="min-w-[7rem] flex-1 space-y-1 sm:flex-none">
          <span className="text-xs font-medium text-gray-500">Semester</span>
          <select value={semester} onChange={(e) => setSemester(e.target.value)} className={inputClass()}>
            {SEMESTERS.map((s) => <option key={s} value={s}>Semester {s}</option>)}
          </select>
        </label>
        <button
          type="button"
          onClick={add}
          disabled={exists}
          title={exists ? 'This group is already listed' : undefined}
          className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-sm font-semibold text-gray-700 transition-colors hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:cursor-not-allowed disabled:text-gray-400"
        >
          <Plus className="h-4 w-4" />
          Add group
        </button>
      </div>
    </fieldset>
  );
}
