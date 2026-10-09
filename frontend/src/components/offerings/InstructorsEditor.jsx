// Req 22, 25: the offering's assigned instructors: the doctors who teach its lectures and the TAs who
// teach its tutorials and labs. Doctors and TAs are not user accounts; they only exist to teach slots.
import { useState } from 'react';
import {
  Plus, Trash2, UserRound, AlertTriangle, Loader2, RotateCw,
} from 'lucide-react';
import Badge from '../ui/Badge';
import { inputClass, labelClass, iconButtonClass, linkButtonClass } from './fieldStyles';
import { accountRow } from './offeringForm';
import { INSTRUCTOR_KIND_LABELS, INSTRUCTOR_KIND_PLURALS } from '../../constants/courseOfferings';

const KIND_COLORS = { doctor: 'indigo', ta: 'violet' };

export default function InstructorsEditor({
  value, onChange, errors = {}, accounts, disabled,
}) {
  const [choice, setChoice] = useState('');
  const chosen = new Set(value.map((i) => i.instructorId).filter(Boolean));
  const available = accounts.accounts.filter((a) => !chosen.has(a._id));
  const kinds = Object.keys(INSTRUCTOR_KIND_LABELS).filter((k) => available.some((a) => a.kind === k));

  const add = () => {
    const instructor = available.find((a) => a._id === choice);
    if (!instructor) return;
    onChange([...value, accountRow(instructor)]);
    setChoice('');
  };
  const remove = (key) => onChange(value.filter((i) => i.key !== key));

  return (
    <fieldset className="space-y-3" disabled={disabled}>
      <legend className={labelClass}>Instructors</legend>
      <p className="-mt-1 text-sm text-gray-500">
        Add the doctors who teach the lectures and the TAs who teach the tutorials and labs. Only these
        instructors can be given its slots, and every slot needs one.
      </p>

      {value.length === 0 && (
        <p className="rounded-xl border border-dashed border-gray-200 px-4 py-3 text-sm text-gray-500">
          No instructors assigned yet. An offering needs at least one before it can be published.
        </p>
      )}

      {value.map((ins) => (
        <div key={ins.key}>
          <div className="flex items-center gap-2">
            <div className={`flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border px-3 py-2.5 ${
              errors[ins.key] ? 'border-red-300 bg-red-50' : 'border-gray-200 bg-gray-50'
            }`}
            >
              {ins.instructorId
                ? <UserRound className="h-4 w-4 shrink-0 text-gray-400" />
                : <AlertTriangle className="h-4 w-4 shrink-0 text-red-600" />}
              <span className="min-w-0 break-words text-sm font-medium text-gray-900">{ins.fullName}</span>
              {ins.email && <span className="min-w-0 break-all text-sm text-gray-500">{ins.email}</span>}
              <span className="ml-auto">
                {ins.instructorId
                  ? <Badge color={KIND_COLORS[ins.kind] || 'gray'}>{INSTRUCTOR_KIND_LABELS[ins.kind] || ins.kind}</Badge>
                  : <Badge color="red">Not a doctor or TA</Badge>}
              </span>
            </div>
            <button type="button" onClick={() => remove(ins.key)} aria-label={`Remove instructor ${ins.fullName}`} className={iconButtonClass('red')}>
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
          {errors[ins.key] && <p className="mt-1 text-sm text-red-600">{errors[ins.key]}</p>}
        </div>
      ))}

      {accounts.loading && (
        <p className="flex items-center gap-2 text-sm text-gray-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading doctors and TAs...</p>
      )}
      {accounts.error && (
        <div className="flex flex-wrap items-center gap-3 text-sm text-red-700">
          <span>{accounts.error}</span>
          <button type="button" onClick={accounts.retry} className={linkButtonClass}><RotateCw className="h-4 w-4" /> Try again</button>
        </div>
      )}
      {!accounts.loading && !accounts.error && (
        available.length ? (
          <div className="flex flex-col gap-2 sm:flex-row">
            <select value={choice} onChange={(e) => setChoice(e.target.value)} aria-label="Doctor or TA to add as instructor" className={inputClass()}>
              <option value="">Choose a doctor or TA...</option>
              {kinds.map((kind) => (
                <optgroup key={kind} label={INSTRUCTOR_KIND_PLURALS[kind]}>
                  {available.filter((a) => a.kind === kind).map((a) => (
                    <option key={a._id} value={a._id}>
                      {a.fullName} ({a.email}){a.department ? ` · ${a.department}` : ''}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            <button type="button" onClick={add} disabled={!choice} className={`${linkButtonClass} shrink-0 disabled:cursor-not-allowed disabled:text-gray-400`}>
              <Plus className="h-4 w-4" />
              Add instructor
            </button>
          </div>
        ) : (
          <p className="text-sm text-gray-500">
            {accounts.accounts.length ? 'Every active doctor and TA is already an instructor of this offering.' : 'There are no active doctors or TAs to choose from.'}
          </p>
        )
      )}
    </fieldset>
  );
}
