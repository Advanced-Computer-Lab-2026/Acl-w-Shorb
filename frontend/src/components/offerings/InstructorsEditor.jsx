// Req 22, 25: the offering's instructors: the doctors who teach its lectures and the TAs who teach its
// tutorials and labs. Doctors and TAs are not user accounts; they only exist to teach slots.
// Picking someone from the list adds them straight away.
import {
  X, AlertTriangle, Loader2, RotateCw,
} from 'lucide-react';
import { inputClass, labelClass, linkButtonClass } from './fieldStyles';
import { accountRow } from './offeringForm';
import { INSTRUCTOR_KIND_LABELS, INSTRUCTOR_KIND_PLURALS } from '../../constants/courseOfferings';

export default function InstructorsEditor({
  value, onChange, errors = {}, accounts, disabled,
}) {
  const chosen = new Set(value.map((i) => i.instructorId).filter(Boolean));
  const available = accounts.accounts.filter((a) => !chosen.has(a._id));
  const kinds = Object.keys(INSTRUCTOR_KIND_LABELS).filter((k) => available.some((a) => a.kind === k));

  const add = (id) => {
    const instructor = available.find((a) => a._id === id);
    if (instructor) onChange([...value, accountRow(instructor)]);
  };
  const remove = (key) => onChange(value.filter((i) => i.key !== key));

  return (
    <fieldset className="space-y-3" disabled={disabled}>
      <legend className={labelClass}>Teaching staff</legend>

      {value.length === 0 ? (
        <p className="text-sm text-gray-500">No one yet.</p>
      ) : (
        <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200">
          {value.map((ins) => (
            <li key={ins.key} className={`px-3 py-2 ${errors[ins.key] ? 'bg-red-50' : ''}`}>
              <div className="flex items-center gap-3">
                {!ins.instructorId && <AlertTriangle className="h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />}
                <span className="min-w-0 flex-1 text-sm">
                  <span className="font-medium text-gray-900 [overflow-wrap:anywhere]">{ins.fullName}</span>
                  <span className="ml-2 text-gray-500">{ins.instructorId ? (INSTRUCTOR_KIND_LABELS[ins.kind] || ins.kind) : 'Not a doctor or TA'}</span>
                </span>
                <button
                  type="button"
                  onClick={() => remove(ins.key)}
                  aria-label={`Remove ${ins.fullName}`}
                  className="rounded-lg p-1.5 text-gray-400 transition-colors hover:bg-red-50 hover:text-red-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              {errors[ins.key] && <p className="mt-1 text-sm text-red-600">{errors[ins.key]}</p>}
            </li>
          ))}
        </ul>
      )}

      {accounts.loading && (
        <p role="status" className="flex items-center gap-2 text-sm text-gray-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading doctors and TAs…</p>
      )}
      {accounts.error && (
        <div className="flex flex-wrap items-center gap-3 text-sm text-red-700">
          <span>{accounts.error}</span>
          <button type="button" onClick={accounts.retry} className={linkButtonClass}><RotateCw className="h-4 w-4" /> Try again</button>
        </div>
      )}
      {!accounts.loading && !accounts.error && available.length > 0 && (
        <select value="" onChange={(e) => add(e.target.value)} aria-label="Add a doctor or TA" className={inputClass()}>
          <option value="">Add a doctor or TA…</option>
          {kinds.map((kind) => (
            <optgroup key={kind} label={INSTRUCTOR_KIND_PLURALS[kind]}>
              {available.filter((a) => a.kind === kind).map((a) => (
                <option key={a._id} value={a._id}>{a.fullName}{a.department ? ` · ${a.department}` : ''}</option>
              ))}
            </optgroup>
          ))}
        </select>
      )}
    </fieldset>
  );
}
