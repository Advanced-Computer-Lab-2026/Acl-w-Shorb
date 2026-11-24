// Req 22, 25: the major / semester groups an offering is for, e.g. "CS sem 5". ALL = every major.
// Picking a group from the list adds it straight away (no separate Add button to forget).
import { X } from 'lucide-react';
import { ELIGIBLE_MAJORS, SEMESTERS, groupLabel } from '../../constants/courseOfferings';
import { inputClass, labelClass } from './fieldStyles';

const sortGroups = (list) => [...list].sort((a, b) => a.major.localeCompare(b.major) || a.semester - b.semester);
const keyOf = (g) => `${g.major}|${g.semester}`;

export default function EligibleGroupsEditor({
  value, onChange, disabled, legend = 'Eligible groups',
}) {
  const taken = new Set(value.map(keyOf));

  const add = (key) => {
    if (!key || taken.has(key)) return;
    const [major, semester] = key.split('|');
    onChange(sortGroups([...value, { major, semester: Number(semester) }]));
  };
  const remove = (g) => onChange(value.filter((x) => x !== g));

  return (
    <fieldset className="space-y-3" disabled={disabled}>
      <legend className={labelClass}>{legend}</legend>

      <div className="flex flex-wrap items-center gap-2">
        {value.length === 0 && <span className="text-sm text-gray-500">No groups yet.</span>}
        {value.map((g) => (
          <span key={keyOf(g)} className="inline-flex items-center gap-1 rounded-full bg-indigo-50 py-1 pl-3 pr-1 text-sm font-semibold text-indigo-700">
            {groupLabel(g)}
            <button
              type="button"
              onClick={() => remove(g)}
              aria-label={`Remove ${groupLabel(g)}`}
              className="rounded-full p-0.5 text-indigo-400 transition-colors hover:bg-indigo-100 hover:text-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </span>
        ))}
      </div>

      <select value="" onChange={(e) => add(e.target.value)} aria-label="Add an eligible group" className={`${inputClass()} sm:!w-56`}>
        <option value="">Add a group…</option>
        {ELIGIBLE_MAJORS.map((m) => (
          <optgroup key={m.value} label={m.label}>
            {SEMESTERS.map((s) => {
              const g = { major: m.value, semester: s };
              return <option key={s} value={keyOf(g)} disabled={taken.has(keyOf(g))}>{groupLabel(g)}</option>;
            })}
          </optgroup>
        ))}
      </select>
    </fieldset>
  );
}
