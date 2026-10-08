// Req 22, 25: the offering's assigned instructors, including the TAs who teach its tutorials and labs.
// Each one has a full name and an email; the email identifies the person across all offerings.
// Instructors linked to a staff account keep their account link and are shown read-only.
import { useId } from 'react';
import { Plus, Trash2, UserRound, AlertTriangle } from 'lucide-react';
import Badge from '../ui/Badge';
import { inputClass, labelClass, iconButtonClass, linkButtonClass } from './fieldStyles';
import { newInstructor, knownWithName, normalizeEmail } from './offeringForm';

function SameNamePrompt({
  row, people, blocking, onUse, onDifferent,
}) {
  return (
    <div className="mt-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-800 sm:col-span-2">
      <p className="flex items-start gap-2">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        <span>
          {people.length === 1 ? 'An instructor with this name already exists.' : 'Instructors with this name already exist.'}
          {' '}Use their email if it is the same person.
        </span>
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        {people.map((p) => (
          <button
            key={p.email}
            type="button"
            onClick={() => onUse(p)}
            className="rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            Use {p.fullName} ({p.email})
          </button>
        ))}
      </div>
      <label className="mt-2 flex items-center gap-2">
        <input type="checkbox" checked={row.differentPerson} onChange={(e) => onDifferent(e.target.checked)} className="h-4 w-4 accent-indigo-600" />
        This is a different person
      </label>
      {blocking && <p className="mt-1 font-semibold text-red-700">Use one of these emails, or confirm this is a different person, to save.</p>}
    </div>
  );
}

export default function InstructorsEditor({
  value, onChange, errors = {}, known = [], disabled,
}) {
  const listId = useId();
  const update = (key, patch) => onChange(value.map((i) => (i.key === key ? { ...i, ...patch } : i)));
  const remove = (key) => onChange(value.filter((i) => i.key !== key));

  // Picking a known name fills in that person's email when the email is still empty.
  const changeName = (ins, fullName) => {
    const patch = { fullName, differentPerson: false };
    const matches = knownWithName(known, fullName);
    if (!ins.email.trim() && matches.length === 1 && matches[0].fullName === fullName) patch.email = matches[0].email;
    update(ins.key, patch);
  };

  return (
    <fieldset className="space-y-3" disabled={disabled}>
      <legend className={labelClass}>Instructors</legend>
      <p className="-mt-1 text-sm text-gray-500">
        Everyone who teaches a lecture, tutorial or lab of this offering, TAs included. Each needs an email, which tells
        apart instructors with the same name. With exactly one instructor, they teach the lecture groups that name no one else.
      </p>

      {value.length === 0 && (
        <p className="rounded-xl border border-dashed border-gray-200 px-4 py-3 text-sm text-gray-500">
          No instructors assigned yet. An offering needs at least one before it can be published.
        </p>
      )}

      <datalist id={listId}>
        {known.map((k) => <option key={k.email} value={k.fullName}>{k.email}</option>)}
      </datalist>

      {value.map((ins, i) => {
        const e = errors[ins.key] || {};
        // Shown while typing: known people with this name, unless the row already uses one of their emails.
        const email = normalizeEmail(ins.email);
        const namesakes = ins.user || known.some((k) => k.email === email) ? [] : knownWithName(known, ins.fullName);
        return (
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
                    onChange={(ev) => changeName(ins, ev.target.value)}
                    list={listId}
                    placeholder="Full name"
                    aria-label={`Instructor ${i + 1} full name`}
                    aria-invalid={Boolean(e.fullName)}
                    className={inputClass(e.fullName)}
                  />
                  {e.fullName && <p className="mt-1 text-sm text-red-600">{e.fullName}</p>}
                </div>
                <div>
                  <input
                    type="email"
                    value={ins.email}
                    onChange={(ev) => update(ins.key, { email: ev.target.value, differentPerson: false })}
                    placeholder="Email"
                    aria-label={`Instructor ${i + 1} email`}
                    aria-invalid={Boolean(e.email)}
                    className={inputClass(e.email)}
                  />
                  {e.email && <p className="mt-1 text-sm text-red-600">{e.email}</p>}
                </div>
                {namesakes.length > 0 && (
                  <SameNamePrompt
                    row={ins}
                    people={namesakes}
                    blocking={Boolean(e.sameName)}
                    onUse={(p) => update(ins.key, { fullName: p.fullName, email: p.email, differentPerson: false })}
                    onDifferent={(checked) => update(ins.key, { differentPerson: checked })}
                  />
                )}
              </div>
            )}
            <button type="button" onClick={() => remove(ins.key)} aria-label={`Remove instructor ${ins.fullName || i + 1}`} className={iconButtonClass('red')}>
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        );
      })}

      <button type="button" onClick={() => onChange([...value, newInstructor()])} className={linkButtonClass}>
        <Plus className="h-4 w-4" />
        Add instructor
      </button>
    </fieldset>
  );
}
