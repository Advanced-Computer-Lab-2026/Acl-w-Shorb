// Req 14: Coordinator assigns or reassigns an advisor to an advising student. Only active advisors in
// the advising system (Req 11) can be chosen; the backend checks the same. Reassigning keeps the
// student's schedule, requests, plans and advisor history.
import { useEffect, useState } from 'react';
import { Loader2, UserCheck, UsersRound } from 'lucide-react';
import Dialog from './ui/Dialog';
import Button from './ui/Button';
import Alert from './ui/Alert';
import { SelectField } from './ui/FormFields';
import { advisorApi } from '../api/advisorApi';
import { studentApi } from '../api/studentApi';
import errorMessage from '../utils/errorMessage';

export default function AssignAdvisorModal({ open, student, onClose, onAssigned }) {
  const current = student?.assignedAdvisor || null;
  const [advisors, setAdvisors] = useState({ loading: true, list: [], error: '' });
  const [attempt, setAttempt] = useState(0);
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

  const options = advisors.list
    .filter((a) => !current || a.email !== current.email)
    .map((a) => ({ value: a.email, label: `${a.fullName} (${a.email})` }));
  const chosen = advisors.list.find((a) => a.email === email);
  const isReassign = Boolean(current);

  const submit = async () => {
    if (!email) { setError('Choose an advisor.'); return; }
    setSaving(true);
    setError('');
    try {
      const data = await studentApi.assignAdvisor(student._id, email);
      onAssigned?.(data.message || `${chosen?.fullName} is now the advisor of ${student.fullName}`);
    } catch (err) {
      setError(errorMessage(err, 'The advisor could not be assigned.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      size="md"
      title={isReassign ? 'Reassign advisor' : 'Assign advisor'}
      description={`Choose the advisor for ${student?.fullName ?? 'this student'}. The student's schedule, requests, plans and advisor history are kept.`}
      busy={saving}
      onClose={onClose}
      onSubmit={submit}
      footer={(
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" icon={UserCheck} loading={saving} loadingText="Saving..." disabled={advisors.loading || !options.length}>
            {isReassign ? 'Reassign advisor' : 'Assign advisor'}
          </Button>
        </>
      )}
    >
      <div className="rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm">
        <p className="font-semibold text-gray-700">Current advisor</p>
        <p className="mt-1 break-words text-gray-900">{current ? `${current.fullName} (${current.email})` : 'None assigned'}</p>
      </div>
      {advisors.loading ? (
        <p role="status" className="flex items-center gap-2 text-sm text-gray-500"><Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />Loading advisors…</p>
      ) : advisors.error ? (
        <Alert>
          {advisors.error}{' '}
          <button type="button" onClick={() => { setAdvisors({ loading: true, list: [], error: '' }); setAttempt((n) => n + 1); }} className="font-semibold underline">Try again</button>
        </Alert>
      ) : options.length === 0 ? (
        <Alert variant="warning" icon={UsersRound}>
          No other active advisor is in the advising system. Add one from Advisor Management first.
        </Alert>
      ) : (
        <SelectField
          label="New advisor"
          icon={UsersRound}
          value={email}
          onChange={(value) => { setEmail(value); setError(''); }}
          options={options}
          placeholder="Select an advisor"
          hint="Only active advisors in the advising system are listed."
        />
      )}
      <Alert>{error}</Alert>
    </Dialog>
  );
}
