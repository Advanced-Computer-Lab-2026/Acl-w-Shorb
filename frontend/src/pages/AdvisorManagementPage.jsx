// Req 11: Coordinator adds an advisor by GUC email (the full name is shown once the email is valid).
// Req 12: removes an advisor by GUC email; their past schedule activity is kept and their advising
// students become unassigned so they can be given a new advisor (Req 14).
// Req 13: the backend emails the advisor after each add / remove.
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Mail, Search, UserMinus, UserPlus } from 'lucide-react';
import { advisorApi } from '../api/advisorApi';
import Button from '../components/ui/OxfordButton';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import { textLinkClass } from '../components/ui/oxford';
import { StatusText } from '../components/requests/RequestList';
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

  const th = 'px-3 py-3 text-left text-sm font-semibold text-indigo-600 first:pl-1 last:pr-1';
  const td = 'px-3 py-4 align-top first:pl-1 last:pr-1';

  return (
    <div className="space-y-6">
      <h1 className="font-serif text-4xl font-semibold text-ink">Advisor Management</h1>
      {success && <p role="status" className="font-semibold text-emerald-800">{success}</p>}

      {/* Req 11-12: find an advisor by GUC email, then add or remove them. */}
      <section aria-label="Add or remove an advisor" className="space-y-4 border border-rule bg-white p-4 sm:p-5">
        <form noValidate onSubmit={(e) => { e.preventDefault(); findAdvisor(); }} className="flex flex-wrap items-end gap-3">
          <div className="min-w-[16rem] flex-1">
            <TextField
              appearance="filter"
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
          <Button type="submit" variant="secondary" icon={Search} loading={lookup.loading} loadingText="Finding…">Find advisor</Button>
        </form>
        {lookup.error && <p role="alert" className="font-semibold text-maroon">{lookup.error}</p>}
        {found && (
          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-rule pt-4">
            <div className="min-w-0">
              <p className="font-semibold text-ink">{found.fullName} <span className="font-normal text-muted">· {found.email}</span></p>
              <p className="mt-0.5 text-sm text-muted">
                {found.alreadyMember ? 'In the advising system' : 'Not in the advising system'}
                {found.assignedStudentCount > 0 && ` · ${found.assignedStudentCount === 1 ? '1 assigned student' : `${found.assignedStudentCount} assigned students`}`}
                {foundInactive && <span className="font-semibold text-maroon"> · account deactivated, so it can&apos;t be added</span>}
              </p>
            </div>
            {found.alreadyMember
              ? <Button variant="secondary" icon={UserMinus} onClick={() => ask('remove', found)}>Remove from advising</Button>
              : <Button icon={UserPlus} disabled={foundInactive} onClick={() => ask('add', found)}>Add to advising</Button>}
          </div>
        )}
      </section>

      <section aria-label="Advisors in the advising system" className="space-y-3">
        {list.loading && <p role="status" className="text-muted">Loading advisors…</p>}
        {list.error ? (
          <p role="alert" className="flex flex-wrap items-center gap-x-4 border-y border-rule py-4 font-semibold text-maroon">
            {list.error}<button type="button" onClick={retry} className={textLinkClass}>Try again</button>
          </p>
        ) : !list.loading && (
          // relative: keeps the screen-reader-only text inside the scroll area, so phones never scroll the page sideways.
          <div className="relative overflow-x-auto">
            <table className="w-full min-w-[44rem] border-t-2 border-indigo-600 text-[15px]">
              <caption className="sr-only">Advisors in the advising system</caption>
              <thead>
                <tr className="border-b border-[#75818a]">
                  <th scope="col" className={th}>Advisor</th>
                  <th scope="col" className={th}>GUC email</th>
                  <th scope="col" className={`${th} text-center`}>Assigned students</th>
                  <th scope="col" className={th}>Account</th>
                  <th scope="col" className={th}><span className="sr-only">Action</span></th>
                </tr>
              </thead>
              <tbody>
                {!members.length ? (
                  <tr className="border-b border-rule"><td colSpan={5} className={`${td} text-muted`}>No advisors in the advising system yet. Add one by GUC email above.</td></tr>
                ) : members.map((advisor) => (
                  <tr key={advisor.id} className="border-b border-rule">
                    <td className={`${td} font-semibold text-ink`}>{advisor.fullName}</td>
                    <td className={`${td} break-all text-ink`}>{advisor.email}</td>
                    <td className={`${td} text-center tabular-nums`}>
                      {advisor.assignedStudentCount
                        ? <Link to={`/students?advisor=${advisor.id}`} className="font-semibold text-indigo-600 underline decoration-1 underline-offset-4 hover:decoration-2">{advisor.assignedStudentCount}<span className="sr-only"> students: open them in Student Management</span></Link>
                        : <span className="text-muted">0</span>}
                    </td>
                    <td className={td}><StatusText status={advisor.accountStatus === 'active' ? 'accepted' : 'rejected'} label={advisor.accountStatus === 'active' ? 'Active' : 'Deactivated'} /></td>
                    <td className={`${td} text-right`}>
                      <button type="button" onClick={() => ask('remove', advisor)} className="text-sm font-semibold text-maroon underline decoration-1 underline-offset-4 hover:decoration-2">
                        Remove<span className="sr-only"> {advisor.fullName} from the advising system</span>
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
                <span className="mt-2 block font-semibold text-maroon">
                  {pending.advisor.assignedStudentCount === 1 ? '1 advising student' : `${pending.advisor.assignedStudentCount} advising students`} assigned to them will become unassigned and need a new advisor.
                </span>
              )}
            </>
          )}
      </ConfirmDialog>
    </div>
  );
}
