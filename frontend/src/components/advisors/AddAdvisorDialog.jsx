// Req 11: Coordinator adds an advisor to the advising system. Instead of typing an exact GUC email, the Coordinator
// picks from the advisor accounts not yet in the system, filtered by name or email as they type. Typing a full
// GUC email narrows the list to that advisor and shows their full name (Req 11's rule), and selects them.
// Req 13: the backend emails the advisor once they are added.
import { useMemo, useState } from 'react';
import { Check, Search, UserPlus } from 'lucide-react';
import Dialog from '../ui/Dialog';
import Button from '../ui/OxfordButton';
import { TextField } from '../ui/FormFields';
import { secondaryButtonClass } from '../ui/oxford';

const normalise = (value) => value.trim().toLowerCase();

export default function AddAdvisorDialog({ candidates, onAdd, onClose }) {
  const [query, setQuery] = useState('');
  const [pickedId, setPickedId] = useState(null);
  const [state, setState] = useState({ saving: false, error: '' });

  const q = normalise(query);
  const matches = useMemo(() => candidates
    .filter((a) => !q || a.fullName.toLowerCase().includes(q) || a.email.toLowerCase().includes(q))
    .sort((a, b) => a.fullName.localeCompare(b.fullName)), [candidates, q]);

  // A full email that matches one active advisor selects them, so typing the email is enough.
  const exact = candidates.find((a) => a.email.toLowerCase() === q && a.accountStatus === 'active');
  const selected = candidates.find((a) => a.id === (pickedId ?? exact?.id)) || null;

  const add = async () => {
    if (!selected) return;
    setState({ saving: true, error: '' });
    const error = await onAdd(selected);
    if (error) setState({ saving: false, error });
  };

  let list;
  if (!candidates.length) {
    list = <p className="py-6 text-center text-muted">Every advisor account is already in the advising system.</p>;
  } else if (!matches.length) {
    list = (
      <p className="py-6 text-center text-muted">
        No advisor account matches “{query.trim()}”.
        {q.includes('@') && <span className="mt-1 block text-sm">Only staff with an Advisor account can be added.</span>}
      </p>
    );
  } else {
    list = (
      <fieldset>
        <legend className="sr-only">Advisor to add</legend>
        <ul className="max-h-72 divide-y divide-rule overflow-y-auto rounded-sm border border-rule">
          {matches.map((a) => {
            const inactive = a.accountStatus !== 'active';
            const isSelected = selected?.id === a.id;
            return (
              <li key={a.id}>
                <label
                  className={`flex items-center gap-3 px-4 py-3 transition-colors ${
                    inactive ? 'cursor-not-allowed bg-canvas/60' : 'cursor-pointer hover:bg-indigo-50'
                  } ${isSelected ? 'bg-indigo-50' : ''} has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:-outline-offset-2 has-[:focus-visible]:outline-indigo-600`}
                >
                  <input
                    type="radio"
                    name="advisor"
                    value={a.id}
                    checked={isSelected}
                    disabled={inactive || state.saving}
                    onChange={() => { setPickedId(a.id); setState({ saving: false, error: '' }); }}
                    className="sr-only"
                  />
                  <span
                    aria-hidden="true"
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                      isSelected ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-[#75818a] bg-white'
                    } ${inactive ? 'opacity-40' : ''}`}
                  >
                    {isSelected && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={`block break-words font-semibold ${inactive ? 'text-muted' : 'text-ink'}`}>{a.fullName}</span>
                    <span className="block break-all text-sm text-muted">{a.email}</span>
                  </span>
                  {inactive && <span className="shrink-0 text-sm text-maroon">Deactivated</span>}
                </label>
              </li>
            );
          })}
        </ul>
      </fieldset>
    );
  }

  return (
    <Dialog
      open
      size="lg"
      appearance="record"
      busy={state.saving}
      onClose={onClose}
      onSubmit={add}
      title="Add an advisor"
      description="Choose a staff member with an Advisor account. They can then be assigned advising students and are notified by email."
      footer={(
        <>
          <button type="button" onClick={onClose} disabled={state.saving} className={secondaryButtonClass}>Cancel</button>
          <Button type="submit" icon={UserPlus} disabled={!selected} loading={state.saving} loadingText="Adding…">
            {selected ? `Add ${selected.fullName}` : 'Add advisor'}
          </Button>
        </>
      )}
    >
      <div className="space-y-3">
        <TextField
          appearance="filter"
          label="Search advisors"
          type="search"
          icon={Search}
          value={query}
          placeholder="Name or GUC email"
          autoComplete="off"
          onChange={(value) => { setQuery(value); setPickedId(null); setState({ saving: false, error: '' }); }}
        />
        {candidates.length > 0 && matches.length > 0 && (
          <p aria-live="polite" className="text-sm text-muted">
            {matches.length} of {candidates.length} advisor account{candidates.length === 1 ? '' : 's'} not in the advising system
          </p>
        )}
        {list}
        {state.error && <p role="alert" className="rounded-sm bg-red-50 px-3 py-2 text-sm text-maroon">{state.error}</p>}
      </div>
    </Dialog>
  );
}
