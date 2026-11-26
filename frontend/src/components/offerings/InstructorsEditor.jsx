// Req 22, 25: the offering's instructors: the doctors who teach its lectures and the TAs who teach its
// tutorials and labs. Doctors and TAs are not user accounts; they only exist to teach classes.
// Picking someone from the list adds them straight away. The picker sits above the list, high on the page,
// so its long list opens downwards.
import { useId } from 'react';
import { X, AlertTriangle } from 'lucide-react';
import { accountRow } from './offeringForm';
import { INSTRUCTOR_KIND_LABELS, INSTRUCTOR_KIND_PLURALS } from '../../constants/courseOfferings';
import { controlClass, fieldLabelClass, textLinkClass } from '../ui/oxford';

export default function InstructorsEditor({
  value, onChange, errors = {}, accounts, disabled,
}) {
  const id = useId();
  const chosen = new Set(value.map((i) => i.instructorId).filter(Boolean));
  const available = accounts.accounts.filter((a) => !chosen.has(a._id));
  const kinds = Object.keys(INSTRUCTOR_KIND_LABELS).filter((k) => available.some((a) => a.kind === k));

  const add = (instructorId) => {
    const instructor = available.find((a) => a._id === instructorId);
    if (instructor) onChange([...value, accountRow(instructor)]);
  };
  const remove = (key) => onChange(value.filter((i) => i.key !== key));

  return (
    <div className="space-y-4">

      {accounts.loading && <p role="status" className="text-sm text-muted">Loading doctors and TAs…</p>}
      {accounts.error && (
        <p role="alert" className="flex flex-wrap items-center gap-x-3 text-sm text-maroon">
          {accounts.error}
          <button type="button" onClick={accounts.retry} className={textLinkClass}>Try again</button>
        </p>
      )}
      {!accounts.loading && !accounts.error && available.length > 0 && (
        <div className="max-w-md">
          <label htmlFor={id} className={fieldLabelClass}>Add a doctor or TA</label>
          <select id={id} value="" disabled={disabled} onChange={(e) => add(e.target.value)} className={`${controlClass()} mt-1`}>
            <option value="">Choose someone…</option>
            {kinds.map((kind) => (
              <optgroup key={kind} label={INSTRUCTOR_KIND_PLURALS[kind]}>
                {available.filter((a) => a.kind === kind).map((a) => (
                  <option key={a._id} value={a._id}>{a.fullName}{a.department ? ` · ${a.department}` : ''}</option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>
      )}
      {value.length === 0 ? (
        <p className="text-muted">No one added yet.</p>
      ) : (
        <ul aria-label="Teaching staff" className="max-w-2xl border-t-2 border-indigo-600">
          {value.map((ins) => (
            <li key={ins.key} className="border-b border-rule py-2">
              <div className="flex items-center gap-4">
                <span className="min-w-0 flex-1 text-[15px] text-ink [overflow-wrap:anywhere]">
                  {!ins.instructorId && <AlertTriangle aria-hidden="true" className="mr-2 inline h-4 w-4 text-maroon" />}
                  {ins.fullName}
                </span>
                <span className={`w-20 text-sm ${ins.instructorId ? 'text-muted' : 'text-maroon'}`}>
                  {ins.instructorId ? (INSTRUCTOR_KIND_LABELS[ins.kind] || ins.kind) : 'Not a doctor or TA'}
                </span>
                <button
                  type="button"
                  onClick={() => remove(ins.key)}
                  disabled={disabled}
                  aria-label={`Remove ${ins.fullName}`}
                  className="grid size-9 place-items-center rounded-sm text-muted hover:bg-indigo-50 hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600"
                >
                  <X aria-hidden="true" className="h-4 w-4" />
                </button>
              </div>
              {errors[ins.key] && <p className="mt-1 text-sm font-semibold text-maroon">{errors[ins.key]}</p>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
