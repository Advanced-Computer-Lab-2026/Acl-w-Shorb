// Req 22, 25: the offering's assigned instructors. Each one has a full name and an optional email.
// Instructors linked to a staff account keep their account link and are shown read-only.
import { Plus, Trash2, UserRound } from 'lucide-react';
import Badge from '../ui/Badge';
import { inputClass, labelClass, iconButtonClass, linkButtonClass } from './fieldStyles';
import { newInstructor } from './offeringForm';

export default function InstructorsEditor({ value, onChange, errors = {}, disabled }) {
  const update = (key, patch) => onChange(value.map((i) => (i.key === key ? { ...i, ...patch } : i)));
  const remove = (key) => onChange(value.filter((i) => i.key !== key));

  return (
    <fieldset className="space-y-3" disabled={disabled}>
      <legend className={labelClass}>Instructors</legend>
      <p className="-mt-1 text-sm text-gray-500">
        With exactly one instructor, they are treated as the lecturer of lecture groups that name no instructor of their own.
      </p>

      {value.length === 0 && (
        <p className="rounded-xl border border-dashed border-gray-200 px-4 py-3 text-sm text-gray-500">No instructors assigned yet.</p>
      )}

      {value.map((ins, i) => (
        <div key={ins.key} className="flex items-start gap-2">
          {ins.user ? (
            <div className="flex min-w-0 flex-1 items-center gap-3 rounded-xl border border-gray-200 bg-gray-50 px-3 py-2.5">
              <UserRound className="h-4 w-4 shrink-0 text-gray-400" />
              <span className="min-w-0 break-words text-sm text-gray-900">{ins.fullName}</span>
              {ins.email && <span className="min-w-0 truncate text-sm text-gray-500">{ins.email}</span>}
              <span className="ml-auto"><Badge color="indigo">Staff account</Badge></span>
            </div>
          ) : (
            <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-2">
              <div>
                <input
                  value={ins.fullName}
                  onChange={(e) => update(ins.key, { fullName: e.target.value })}
                  placeholder="Full name"
                  aria-label={`Instructor ${i + 1} full name`}
                  aria-invalid={Boolean(errors[ins.key]?.fullName)}
                  className={inputClass(errors[ins.key]?.fullName)}
                />
                {errors[ins.key]?.fullName && <p className="mt-1 text-sm text-red-600">{errors[ins.key].fullName}</p>}
              </div>
              <div>
                <input
                  type="email"
                  value={ins.email}
                  onChange={(e) => update(ins.key, { email: e.target.value })}
                  placeholder="Email (optional)"
                  aria-label={`Instructor ${i + 1} email`}
                  aria-invalid={Boolean(errors[ins.key]?.email)}
                  className={inputClass(errors[ins.key]?.email)}
                />
                {errors[ins.key]?.email && <p className="mt-1 text-sm text-red-600">{errors[ins.key].email}</p>}
              </div>
            </div>
          )}
          <button type="button" onClick={() => remove(ins.key)} aria-label={`Remove instructor ${ins.fullName || i + 1}`} className={iconButtonClass('red')}>
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      ))}

      <button type="button" onClick={() => onChange([...value, newInstructor()])} className={linkButtonClass}>
        <Plus className="h-4 w-4" />
        Add instructor
      </button>
    </fieldset>
  );
}
