// Req 14: Coordinator assigns or reassigns an advisor to an advising student. Only active advisors in
// the advising system (Req 11) can be chosen; the backend checks the same. Reassigning keeps the
// student's schedule, requests, plans and advisor history.
// Looks like Advisor management's "Add an advisor" dialog: a search over the advisors as selectable rows.
import { useEffect, useState } from 'react';
import { Check, Loader2, Search, UserCheck } from 'lucide-react';
import Dialog from './ui/Dialog';
import Button from './ui/OxfordButton';
import { TextField } from './ui/FormFields';
import { secondaryButtonClass, textLinkClass } from './ui/oxford';
import { advisorApi } from '../api/advisorApi';
import { studentApi } from '../api/studentApi';
import errorMessage from '../utils/errorMessage';

export default function AssignAdvisorModal({ open, student, onClose, onAssigned }) {
  const current = student?.assignedAdvisor || null;
  const [advisors, setAdvisors] = useState({ loading: true, list: [], error: '' });
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState('');
  const [email, setEmail] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // The parent mounts this dialog only while it is open, so every opening starts from a clean state.
  useEffect(() => {
    let ignore = false;
    advisorApi.getAdvisors()
      .then((data) => {
        if (ignore) return;
        const eligible = (data.advisors || []).filter((a) => a.inAdvising && a.accountStatus === 'active');
        setAdvisors({ loading: false, list: eligible, error: '' });
      })
      .catch((err) => { if (!ignore) setAdvisors({ loading: false, list: [], error: errorMessage(err, 'Advisors could not be loaded.') }); });
    return () => { ignore = true; };
  }, [attempt]);

  // Everyone but the current advisor, filtered by name or email.
  const candidates = advisors.list.filter((a) => !current || a.email !== current.email);
  const q = query.trim().toLowerCase();
  const matches = candidates
    .filter((a) => !q || a.fullName.toLowerCase().includes(q) || a.email.toLowerCase().includes(q))
    .sort((a, b) => a.fullName.localeCompare(b.fullName));
  const chosen = candidates.find((a) => a.email === email) || null;
  const isReassign = Boolean(current);

  const submit = async () => {
    if (!chosen) { setError('Choose an advisor.'); return; }
    setSaving(true);
    setError('');
    try {
      const data = await studentApi.assignAdvisor(student._id, chosen.email);
      onAssigned?.(data.message || `${chosen.fullName} is now the advisor of ${student.fullName}`);
    } catch (err) {
      setError(errorMessage(err, 'The advisor could not be assigned.'));
    } finally {
      setSaving(false);
    }
  };

  let list;
  if (advisors.loading) {
    list = <p role="status" className="flex items-center justify-center gap-2 py-6 text-muted"><Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />Loading advisors…</p>;
  } else if (advisors.error) {
    list = (
      <p role="alert" className="flex flex-wrap items-center gap-x-3 rounded-sm bg-red-50 px-3 py-2 text-sm text-maroon">
        {advisors.error}
        <button type="button" onClick={() => { setAdvisors({ loading: true, list: [], error: '' }); setAttempt((n) => n + 1); }} className={textLinkClass}>Try again</button>
      </p>
    );
  } else if (!candidates.length) {
    list = <p className="py-6 text-center text-muted">No other active advisor is in the advising system. Add one from Advisor management first.</p>;
  } else if (!matches.length) {
    list = <p className="py-6 text-center text-muted">No advisor matches “{query.trim()}”.</p>;
  } else {
    list = (
      <fieldset>
        <legend className="sr-only">New advisor</legend>
        <ul className="max-h-72 divide-y divide-rule overflow-y-auto rounded-sm border border-rule">
          {matches.map((a) => {
            const isSelected = chosen?.email === a.email;
            return (
              <li key={a.id}>
                <label className={`flex cursor-pointer items-center gap-3 px-4 py-3 transition-colors hover:bg-indigo-50 ${isSelected ? 'bg-indigo-50' : ''} has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:-outline-offset-2 has-[:focus-visible]:outline-indigo-600`}>
                  <input
                    type="radio"
                    name="advisor"
                    value={a.email}
                    checked={isSelected}
                    disabled={saving}
                    onChange={() => { setEmail(a.email); setError(''); }}
                    className="sr-only"
                  />
                  <span
                    aria-hidden="true"
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${isSelected ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-[#75818a] bg-white'}`}
                  >
                    {isSelected && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block break-words font-semibold text-ink">{a.fullName}</span>
                    <span className="block break-all text-sm text-muted">{a.email}</span>
                  </span>
                  {a.assignedStudentCount > 0 && (
                    <span className="shrink-0 text-sm tabular-nums text-muted">
                      {a.assignedStudentCount} {a.assignedStudentCount === 1 ? 'student' : 'students'}
                    </span>
                  )}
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
      open={open}
      size="lg"
      appearance="record"
      title={isReassign ? 'Reassign advisor' : 'Assign advisor'}
      busy={saving}
      onClose={onClose}
      onSubmit={submit}
      footer={(
        <>
          <button type="button" onClick={onClose} disabled={saving} className={secondaryButtonClass}>Cancel</button>
          <Button type="submit" icon={UserCheck} disabled={!chosen} loading={saving} loadingText="Saving…">
            {chosen ? `${isReassign ? 'Reassign to' : 'Assign'} ${chosen.fullName}` : isReassign ? 'Reassign advisor' : 'Assign advisor'}
          </Button>
        </>
      )}
    >
      <div className="space-y-3">
        <div className="rounded-sm border border-rule bg-[#f3f4f9] px-4 py-3">
          <p className="text-sm font-semibold text-ink">Current advisor</p>
          <p className="mt-0.5 break-words text-sm text-muted">{current ? `${current.fullName} · ${current.email}` : 'None assigned'}</p>
        </div>
        {candidates.length > 0 && !advisors.loading && (
          <TextField
            appearance="filter"
            label="Search advisors"
            type="search"
            icon={Search}
            value={query}
            placeholder="Name or GUC email"
            autoComplete="off"
            onChange={(value) => { setQuery(value); setError(''); }}
          />
        )}
        {list}
        {error && <p role="alert" className="rounded-sm bg-red-50 px-3 py-2 text-sm text-maroon">{error}</p>}
      </div>
    </Dialog>
  );
}
