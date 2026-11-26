// Req 22, 25: the major / semester groups an offering is for, e.g. "CS sem 5". ALL = every major.
// Picking a group from the list adds it straight away (no separate Add button to forget). The picker sits above
// the chosen groups, high on the page, so its list opens downwards.
import { useId } from 'react';
import { X } from 'lucide-react';
import { ELIGIBLE_MAJORS, SEMESTERS, groupLabel } from '../../constants/courseOfferings';
import { controlClass, fieldLabelClass } from '../ui/oxford';

const sortGroups = (list) => [...list].sort((a, b) => a.major.localeCompare(b.major) || a.semester - b.semester);
const keyOf = (g) => `${g.major}|${g.semester}`;

export default function EligibleGroupsEditor({ value, onChange, disabled }) {
  const id = useId();
  const taken = new Set(value.map(keyOf));

  const add = (key) => {
    if (!key || taken.has(key)) return;
    const [major, semester] = key.split('|');
    onChange(sortGroups([...value, { major, semester: Number(semester) }]));
  };
  const remove = (g) => onChange(value.filter((x) => x !== g));

  return (
    <div className="space-y-4">
      <div className="max-w-xs">
        <label htmlFor={id} className={fieldLabelClass}>Add a group</label>
        <select id={id} value="" disabled={disabled} onChange={(e) => add(e.target.value)} className={`${controlClass()} mt-1`}>
          <option value="">Major and semester…</option>
          {ELIGIBLE_MAJORS.map((m) => (
            <optgroup key={m.value} label={m.label}>
              {SEMESTERS.map((s) => {
                const g = { major: m.value, semester: s };
                return <option key={s} value={keyOf(g)} disabled={taken.has(keyOf(g))}>{groupLabel(g)}</option>;
              })}
            </optgroup>
          ))}
        </select>
      </div>
      <ul aria-label="Chosen groups" className="flex min-h-11 flex-wrap items-center gap-2">
        {value.length === 0 && <li className="text-muted">No groups chosen.</li>}
        {value.map((g) => (
          <li key={keyOf(g)} className="inline-flex min-h-9 items-center gap-1 rounded-sm border border-rule bg-white pl-3 pr-1 text-[15px] text-ink">
            {groupLabel(g)}
            <button
              type="button"
              onClick={() => remove(g)}
              disabled={disabled}
              aria-label={`Remove ${groupLabel(g)}`}
              className="grid size-7 place-items-center rounded-sm text-muted hover:bg-indigo-50 hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600"
            >
              <X aria-hidden="true" className="h-4 w-4" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
