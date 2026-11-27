import TableLoading from '../components/ui/TableLoading';
// Req 11: Coordinator adds an advisor to the advising system ("Add advisor": pick an advisor account by name or
// GUC email, see AddAdvisorDialog). Req 12: removes one from the table; their past schedule activity is kept and
// their advising students become unassigned so they can be given a new advisor (Req 14).
// Req 13: the backend emails the advisor after each add / remove.
// Laid out like the admin lists (User accounts): serif title with the action, the filter bar, then the table card.
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, UserMinus, UserPlus } from 'lucide-react';
import { advisorApi } from '../api/advisorApi';
import AddAdvisorDialog from '../components/advisors/AddAdvisorDialog';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import FilterBar from '../components/ui/FilterBar';
import PageHeader from '../components/ui/PageHeader';
import TransientStatus from '../components/ui/TransientStatus';
import { TextField } from '../components/ui/FormFields';
import { StatusText } from '../components/requests/RequestList';
import { primaryButtonClass, textLinkClass } from '../components/ui/oxford';
import errorMessage from '../utils/errorMessage';
import '../components/ui/RecordTable.css';
import '../components/ui/DataCard.css';

// { message, emailFailed }: a failed notification email stays on screen instead of fading.
function membershipResult(data, fallback) {
  const base = data?.message || fallback;
  const emailFailed = data?.emailSent === false;
  return {
    message: emailFailed ? `${base}. The notification email could not be sent.` : `${base}. A notification email was sent to the advisor.`,
    emailFailed,
  };
}

export default function AdvisorManagementPage() {
  const [list, setList] = useState({ loading: true, advisors: [], error: '' });
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState(null); // the advisor being removed
  const [removeState, setRemoveState] = useState({ busy: false, error: '' });
  const [success, setSuccess] = useState(null);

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

  // Returns an error message for the dialog to show, or nothing once the advisor was added.
  const addAdvisor = async (advisor) => {
    try {
      const data = await advisorApi.addAdvisor(advisor.email);
      await load();
      setAdding(false);
      setSuccess(membershipResult(data, `${advisor.fullName} was added as an advisor`));
      return null;
    } catch (err) {
      return errorMessage(err, 'The advisor could not be added.');
    }
  };

  const removeAdvisor = async () => {
    setRemoveState({ busy: true, error: '' });
    try {
      const data = await advisorApi.removeAdvisor(removing.email);
      await load();
      setSuccess(membershipResult(data, `${removing.fullName} was removed from the advising system`));
      setRemoving(null);
      setRemoveState({ busy: false, error: '' });
    } catch (err) {
      setRemoveState({ busy: false, error: errorMessage(err, 'The advisor could not be removed.') });
    }
  };

  const members = list.advisors.filter((a) => a.inAdvising);
  const candidates = list.advisors.filter((a) => !a.inAdvising);
  const q = search.trim().toLowerCase();
  const shown = q ? members.filter((a) => a.fullName.toLowerCase().includes(q) || a.email.toLowerCase().includes(q)) : members;

  let body;
  if (list.error) {
    body = (
      <p role="alert" className="flex flex-wrap items-center gap-x-3 text-maroon">
        {list.error}
        <button type="button" onClick={retry} className={textLinkClass}>Try again</button>
      </p>
    );
  } else if (list.loading) {
    body = null;
  } else if (!members.length) {
    body = (
      <div className="data-card space-y-1">
        <p className="font-semibold text-ink">No advisors in the advising system yet.</p>
        <p className="flex flex-wrap items-center gap-x-3 text-muted">
          Add staff with an Advisor account so advising students can be assigned to them.
          {candidates.length > 0 && <button type="button" onClick={() => { setSuccess(null); setAdding(true); }} className={textLinkClass}>Add the first advisor</button>}
        </p>
      </div>
    );
  } else if (!shown.length) {
    body = (
      <p className="flex flex-wrap items-center gap-x-3 text-muted">
        No advisors match “{search.trim()}”.
        <button type="button" onClick={() => setSearch('')} className={textLinkClass}>Clear search</button>
      </p>
    );
  } else {
    body = (
      <div className="data-card record-table-surface">
        <p aria-live="polite" className="mb-3 text-sm text-muted">
          {q ? `${shown.length} of ${members.length}` : members.length} advisor{members.length === 1 ? '' : 's'} in the advising system
        </p>
        {/* relative: keeps the screen-reader-only text inside the scroll area, so phones never scroll the page sideways. */}
        <div className="relative overflow-x-auto" role="region" aria-label="Advisors in the advising system" tabIndex={0}>
          <table className="record-table min-w-[44rem]">
            <caption className="sr-only">Advisors in the advising system</caption>
            <thead>
              <tr>
                <th scope="col">Advisor</th>
                <th scope="col">GUC email</th>
                <th scope="col" className="data-center w-48">Assigned students</th>
                <th scope="col" className="w-48 !pl-8">Account</th>
                <th scope="col" className="w-28"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {shown.map((advisor) => (
                <tr key={advisor.id}>
                  <th scope="row" className="!font-normal"><span className="block break-words font-semibold text-ink">{advisor.fullName}</span></th>
                  <td className="break-all">{advisor.email}</td>
                  <td className="data-center tabular-nums">
                    {advisor.assignedStudentCount
                      ? <Link to={`/students?advisor=${advisor.id}`} className="font-semibold text-indigo-600 underline decoration-1 underline-offset-4 hover:decoration-2">{advisor.assignedStudentCount}<span className="sr-only"> students: open them in Student Management</span></Link>
                      : <span className="text-muted">0</span>}
                  </td>
                  <td className="whitespace-nowrap !pl-8"><StatusText status={advisor.accountStatus === 'active' ? 'active' : 'inactive'} label={advisor.accountStatus === 'active' ? 'Active' : 'Deactivated'} /></td>
                  <td className="whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => { setSuccess(null); setRemoveState({ busy: false, error: '' }); setRemoving(advisor); }}
                      className="text-sm font-semibold text-maroon underline decoration-1 underline-offset-4 hover:decoration-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
                    >
                      Remove<span className="sr-only"> {advisor.fullName} from the advising system</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Advisor management"
        actions={!list.loading && !list.error && (
          <button type="button" onClick={() => { setSuccess(null); setAdding(true); }} className={primaryButtonClass}>
            <UserPlus aria-hidden="true" className="h-4 w-4" />Add advisor
          </button>
        )}
      />

      {members.length > 0 && (
        <FilterBar
          label="Advisor search"
          search={<TextField appearance="filter" label="Search" icon={Search} type="search" value={search} onChange={setSearch} placeholder="Name or GUC email" />}
          onClear={search ? () => setSearch('') : undefined}
        />
      )}

      {success && (success.emailFailed
        ? <p role="status" className="text-ink">{success.message}</p>
        : <TransientStatus message={success.message} onDismiss={setSuccess} />)}

      <TableLoading loading={list.loading && !list.error} initialHeight={390}>{body}</TableLoading>

      {adding && <AddAdvisorDialog candidates={candidates} onAdd={addAdvisor} onClose={() => setAdding(false)} />}

      {/* Req 12 */}
      <ConfirmDialog
        open={Boolean(removing)}
        title={`Remove ${removing?.fullName}?`}
        confirmLabel="Remove advisor"
        confirmVariant="danger"
        icon={UserMinus}
        loading={removeState.busy}
        error={removeState.error}
        onConfirm={removeAdvisor}
        onCancel={() => setRemoving(null)}
      >
        {removing?.email} will leave the advising system. Their previous actions stay in the schedule history, and they will be notified by email.
        {removing?.assignedStudentCount > 0 && (
          <span className="mt-2 block font-semibold text-maroon">
            {removing.assignedStudentCount === 1 ? '1 advising student' : `${removing.assignedStudentCount} advising students`} assigned to them will become unassigned and need a new advisor.
          </span>
        )}
      </ConfirmDialog>
    </div>
  );
}
