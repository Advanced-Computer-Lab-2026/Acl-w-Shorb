// Req 11: Coordinator adds an advisor by GUC email (the full name is shown once the email is valid).
// Req 12: removes an advisor by GUC email; their past schedule activity is kept and their advising
// students become unassigned so they can be given a new advisor (Req 14).
// Req 13: the backend emails the advisor after each add / remove.
import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle, CheckCircle2, Loader2, Mail, RotateCw, Search, UserMinus, UserPlus, UsersRound,
} from 'lucide-react';
import { advisorApi } from '../api/advisorApi';
import Button from '../components/ui/Button';
import Alert from '../components/ui/Alert';
import Badge from '../components/ui/Badge';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import EmptyState from '../components/ui/EmptyState';
import { TextField } from '../components/ui/FormFields';
import errorMessage from '../utils/errorMessage';

const STAFF_DOMAIN = '@guc.edu.eg';

function emailProblem(value) {
  const email = value.trim().toLowerCase();
  if (!email) return 'Enter the advisor’s GUC email.';
  if (!/^[^\s@]+@guc\.edu\.eg$/.test(email)) return `Enter a GUC staff email ending in ${STAFF_DOMAIN}.`;
  return '';
}

function membershipMessage(data, fallback) {
  const base = data?.message || fallback;
  return data?.emailSent === false
    ? `${base}. The notification email could not be sent.`
    : `${base}. A notification email was sent to the advisor.`;
}

export default function AdvisorManagementPage() {
  const [list, setList] = useState({ loading: true, advisors: [], error: '' });
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState('');
  const [lookup, setLookup] = useState({ loading: false, advisor: null, error: '' });
  const [success, setSuccess] = useState('');
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(null); // { action: 'add' | 'remove', advisor }
  const [actionError, setActionError] = useState('');

  const load = useCallback(async () => {
    try {
      const data = await advisorApi.getAdvisors();
      setList({ loading: false, advisors: data.advisors || [], error: '' });
    } catch (err) {
      setList({ loading: false, advisors: [], error: errorMessage(err, 'Advisors could not be loaded.') });
    }
  }, []);

  useEffect(() => {
    let ignore = false;
    advisorApi.getAdvisors()
      .then((data) => { if (!ignore) setList({ loading: false, advisors: data.advisors || [], error: '' }); })
      .catch((err) => { if (!ignore) setList({ loading: false, advisors: [], error: errorMessage(err, 'Advisors could not be loaded.') }); });
    return () => { ignore = true; };
  }, []);

  const retry = () => { setList({ loading: true, advisors: [], error: '' }); load(); };

  const findAdvisor = async () => {
    const problem = emailProblem(email);
    setEmailError(problem);
    setSuccess('');
    if (problem) { setLookup({ loading: false, advisor: null, error: '' }); return; }
    setLookup({ loading: true, advisor: null, error: '' });
    try {
      const advisor = await advisorApi.lookupAdvisor(email.trim().toLowerCase());
      setLookup({ loading: false, advisor, error: '' });
    } catch (err) {
      setLookup({ loading: false, advisor: null, error: errorMessage(err, 'No advisor found with this email.') });
    }
  };

  const confirmAction = async () => {
    const { action, advisor } = pending;
    setBusy(true);
    setActionError('');
    try {
      const data = action === 'add'
        ? await advisorApi.addAdvisor(advisor.email)
        : await advisorApi.removeAdvisor(advisor.email);
      await load();
      setPending(null);
      setEmail('');
      setLookup({ loading: false, advisor: null, error: '' });
      setSuccess(membershipMessage(data, action === 'add' ? `${advisor.fullName} was added as an advisor` : `${advisor.fullName} was removed from the advising system`));
    } catch (err) {
      setActionError(errorMessage(err, action === 'add' ? 'The advisor could not be added.' : 'The advisor could not be removed.'));
    } finally {
      setBusy(false);
    }
  };

  const ask = (action, advisor) => { setActionError(''); setSuccess(''); setPending({ action, advisor }); };

  const members = list.advisors.filter((a) => a.inAdvising);
  const found = lookup.advisor;
  const foundInactive = found?.accountStatus === 'inactive';

  return (
    <div className="space-y-6">
      <div className="max-w-2xl">
        <h1 className="text-3xl font-bold text-gray-900">Advisor Management</h1>
        <p className="mt-2 text-gray-500">
          Add advisors to the advising system or remove them using their GUC email. The advisor is emailed after each change, and removing an advisor keeps their previous actions in the schedule history.
        </p>
      </div>

      <Alert variant="success" icon={CheckCircle2}>{success}</Alert>

      <section aria-labelledby="find-advisor-title" className="space-y-4 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6">
        <div>
          <h2 id="find-advisor-title" className="text-lg font-semibold text-gray-900">Add or remove by GUC email</h2>
          <p className="mt-1 text-sm text-gray-500">Enter the advisor’s email to see their full name, then add or remove them.</p>
        </div>
        <form
          noValidate
          onSubmit={(e) => { e.preventDefault(); findAdvisor(); }}
          className="flex flex-col gap-3 sm:flex-row sm:items-start"
        >
          <div className="flex-1">
            <TextField
              label="Advisor GUC email"
              type="email"
              icon={Mail}
              value={email}
              placeholder={`name${STAFF_DOMAIN}`}
              autoComplete="off"
              error={emailError}
              onChange={(value) => { setEmail(value); setEmailError(''); setLookup({ loading: false, advisor: null, error: '' }); }}
            />
          </div>
          <div className="sm:pt-7">
            <Button type="submit" variant="secondary" icon={Search} loading={lookup.loading} loadingText="Finding...">Find advisor</Button>
          </div>
        </form>

        <Alert>{lookup.error}</Alert>

        {found && (
          <div className="flex flex-col gap-4 rounded-xl border border-indigo-100 bg-indigo-50 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wider text-indigo-700">Advisor found</p>
              <p className="mt-1 break-words text-base font-semibold text-gray-900">{found.fullName}</p>
              <p className="break-all text-sm text-gray-600">{found.email}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <Badge color={found.alreadyMember ? 'indigo' : 'gray'}>{found.alreadyMember ? 'In advising system' : 'Not in advising system'}</Badge>
                {found.assignedStudentCount > 0 && <Badge color="amber">{found.assignedStudentCount === 1 ? '1 assigned student' : `${found.assignedStudentCount} assigned students`}</Badge>}
                {foundInactive && <Badge color="red">Account deactivated</Badge>}
              </div>
            </div>
            {found.alreadyMember ? (
              <Button variant="danger" icon={UserMinus} onClick={() => ask('remove', found)}>Remove from advising</Button>
            ) : (
              <div className="space-y-1 sm:text-right">
                <Button icon={UserPlus} disabled={foundInactive} onClick={() => ask('add', found)}>Add to advising</Button>
                {foundInactive && <p className="text-xs text-gray-600">A deactivated account can’t be added.</p>}
              </div>
            )}
          </div>
        )}
      </section>

      <section aria-labelledby="members-title" className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 px-5 py-4 sm:px-6">
          <h2 id="members-title" className="text-lg font-semibold text-gray-900">Advisors in the advising system</h2>
          {!list.loading && !list.error && <p className="text-sm text-gray-500" aria-live="polite">{members.length} advisor{members.length === 1 ? '' : 's'}</p>}
        </div>
        {list.loading ? (
          <p role="status" className="flex items-center justify-center gap-2 px-6 py-12 text-sm text-gray-500"><Loader2 aria-hidden="true" className="h-5 w-5 animate-spin text-indigo-600" />Loading advisors…</p>
        ) : list.error ? (
          <div className="p-6">
            <Alert icon={AlertCircle}>{list.error}</Alert>
            <div className="mt-4"><Button variant="secondary" icon={RotateCw} onClick={retry}>Try again</Button></div>
          </div>
        ) : members.length === 0 ? (
          <div className="p-6"><EmptyState icon={UsersRound} title="No advisors in the advising system" description="Add an advisor using their GUC email above." /></div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[48rem] text-left text-sm">
              <thead className="bg-gray-50 text-xs uppercase tracking-wider text-gray-500">
                <tr>
                  <th scope="col" className="px-6 py-3 font-semibold">Full name</th>
                  <th scope="col" className="px-6 py-3 font-semibold">GUC email</th>
                  <th scope="col" className="px-6 py-3 text-right font-semibold">Assigned students</th>
                  <th scope="col" className="px-6 py-3 font-semibold">Account</th>
                  <th scope="col" className="px-6 py-3 text-right font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {members.map((advisor) => (
                  <tr key={advisor.id}>
                    <td className="break-words px-6 py-4 font-medium text-gray-900">{advisor.fullName}</td>
                    <td className="break-all px-6 py-4 text-gray-600">{advisor.email}</td>
                    <td className="px-6 py-4 text-right tabular-nums text-gray-700">{advisor.assignedStudentCount ?? 0}</td>
                    <td className="px-6 py-4"><Badge color={advisor.accountStatus === 'active' ? 'green' : 'red'}>{advisor.accountStatus === 'active' ? 'Active' : 'Deactivated'}</Badge></td>
                    <td className="px-6 py-4 text-right">
                      <button
                        type="button"
                        onClick={() => ask('remove', advisor)}
                        aria-label={`Remove ${advisor.fullName} from the advising system`}
                        className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold text-red-700 transition-colors hover:bg-red-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                      >
                        <UserMinus aria-hidden="true" className="h-4 w-4" />Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(pending)}
        title={pending?.action === 'add' ? `Add ${pending?.advisor.fullName}?` : `Remove ${pending?.advisor.fullName}?`}
        confirmLabel={pending?.action === 'add' ? 'Add advisor' : 'Remove advisor'}
        confirmVariant={pending?.action === 'add' ? 'primary' : 'danger'}
        icon={pending?.action === 'add' ? UserPlus : UserMinus}
        loading={busy}
        error={actionError}
        onConfirm={confirmAction}
        onCancel={() => setPending(null)}
      >
        {pending?.action === 'add'
          ? <>{pending?.advisor.email} will join the advising system and can be assigned advising students. They will be notified by email.</>
          : (
            <>
              {pending?.advisor.email} will leave the advising system. Their previous actions stay in the schedule history, and they will be notified by email.
              {pending?.advisor.assignedStudentCount > 0 && (
                <span className="mt-2 block font-semibold text-amber-800">
                  {pending.advisor.assignedStudentCount === 1 ? '1 advising student' : `${pending.advisor.assignedStudentCount} advising students`} assigned to them will become unassigned and need a new advisor.
                </span>
              )}
            </>
          )}
      </ConfirmDialog>
    </div>
  );
}
