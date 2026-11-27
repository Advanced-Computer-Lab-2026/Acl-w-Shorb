import TableLoading from '../../components/ui/TableLoading';
// Req 10: Administrator activates or deactivates any user account (students and staff).
// Deactivation blocks login only; nothing is deleted. Admins can't change their own account.
// Laid out like Course offerings: serif title, the filter bar, the status filter, then the table card (10 a page).
import { useCallback, useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { userApi } from '../../api/userApi';
import AccountStatusToggle from '../../components/AccountStatusToggle';
import FilterBar from '../../components/ui/FilterBar';
import PageHeader from '../../components/ui/PageHeader';
import RecordPagination from '../../components/ui/RecordPagination';
import TransientStatus from '../../components/ui/TransientStatus';
import { SelectField, TextField } from '../../components/ui/FormFields';
import { StatusFilter, StatusText } from '../../components/requests/RequestList';
import { textLinkClass } from '../../components/ui/oxford';
import { ROLE_LABELS } from '../../constants/roles';
import errorMessage from '../../utils/errorMessage';
import '../../components/ui/RecordTable.css';
import '../../components/ui/DataCard.css';

const ROLE_OPTIONS = Object.entries(ROLE_LABELS).map(([value, label]) => ({ value, label }));
const EMPTY_FILTERS = { search: '', role: '', accountStatus: '' };
const PER_PAGE = 10;

export default function UserAccountsPage() {
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [query, setQuery] = useState(EMPTY_FILTERS); // debounced copy sent to the API
  const [result, setResult] = useState({ loading: true, users: [], error: '' });
  const [attempt, setAttempt] = useState(0);
  const [success, setSuccess] = useState('');
  const [page, setPage] = useState(0);

  useEffect(() => {
    const timer = setTimeout(() => setQuery(filters), 300);
    return () => clearTimeout(timer);
  }, [filters]);

  useEffect(() => {
    const controller = new AbortController();
    const params = Object.fromEntries(Object.entries(query).filter(([, v]) => v.trim()));
    userApi.listUsers(params, { signal: controller.signal })
      .then((data) => { if (!controller.signal.aborted) setResult({ loading: false, users: data.users || [], error: '' }); })
      .catch((err) => { if (!controller.signal.aborted) setResult({ loading: false, users: [], error: errorMessage(err, 'User accounts could not be loaded.') }); });
    return () => controller.abort();
  }, [query, attempt]);

  const update = (name, value) => {
    setResult((r) => ({ ...r, loading: true }));
    setFilters((f) => ({ ...f, [name]: value }));
    setPage(0);
  };
  const hasFilters = Object.values(filters).some(Boolean);
  const reset = () => { setResult((r) => ({ ...r, loading: true })); setFilters(EMPTY_FILTERS); setPage(0); };
  const retry = () => { setResult({ loading: true, users: [], error: '' }); setAttempt((n) => n + 1); };

  const changed = useCallback((id, status, message) => {
    setResult((r) => ({ ...r, users: r.users.map((u) => (u.id === id ? { ...u, accountStatus: status } : u)) }));
    setSuccess(message);
  }, []);

  const { users, loading, error } = result;
  const pageCount = Math.max(1, Math.ceil(users.length / PER_PAGE));
  const current = Math.min(page, pageCount - 1);
  const rows = users.slice(current * PER_PAGE, (current + 1) * PER_PAGE);

  let body;
  if (error) {
    body = (
      <p role="alert" className="flex flex-wrap items-center gap-x-3 text-maroon">
        {error}
        <button type="button" onClick={retry} className={textLinkClass}>Try again</button>
      </p>
    );
  } else if (loading && !users.length) {
    body = null;
  } else if (!users.length) {
    body = (
      <p className="flex flex-wrap items-center gap-x-3 text-muted">
        {hasFilters ? 'No accounts match these filters.' : 'No accounts yet.'}
        {hasFilters && <button type="button" onClick={reset} className={textLinkClass}>Clear filters</button>}
      </p>
    );
  } else {
    body = (
      <div aria-busy={loading} className={`data-card record-table-surface transition-opacity ${loading ? 'opacity-60' : ''}`}>
        <p aria-live="polite" className="mb-3 text-sm text-muted">{users.length} account{users.length === 1 ? '' : 's'}</p>
        <div className="relative overflow-x-auto" role="region" aria-label="User accounts" tabIndex={0}>
          <table className="record-table min-w-[48rem]">
            <caption className="sr-only">User accounts</caption>
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">GUC email</th>
                <th scope="col" className="w-44">Role</th>
                <th scope="col" className="w-40">Status</th>
                <th scope="col" className="w-36"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((u) => {
                const active = u.accountStatus === 'active';
                return (
                  <tr key={u.id}>
                    <th scope="row" className="!font-normal">
                      <span className="block break-words font-semibold text-ink">{u.fullName}</span>
                      {u.studentId && <span className="block text-sm text-muted">{u.studentId}{u.studentType ? ` · ${u.studentType} student` : ''}</span>}
                    </th>
                    <td className="break-all">{u.email}</td>
                    <td className="whitespace-nowrap">{ROLE_LABELS[u.role] || u.role}</td>
                    <td className="whitespace-nowrap"><StatusText status={active ? 'active' : 'inactive'} label={active ? 'Active' : 'Deactivated'} /></td>
                    <td className="whitespace-nowrap">
                      {u.isSelf
                        ? <span className="text-sm text-muted">You</span>
                        : <AccountStatusToggle compact account={u} onChanged={(status, message) => changed(u.id, status, message)} />}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {pageCount > 1 && <RecordPagination label="Account pages" pageIndex={current} pageCount={pageCount} onPageChange={setPage} />}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader title="User accounts" />

      <FilterBar
        label="Account filters"
        search={<TextField appearance="filter" label="Search" icon={Search} type="search" value={filters.search} onChange={(v) => update('search', v)} placeholder="Name, GUC email or student ID" />}
        onClear={hasFilters ? reset : undefined}
      >
        <SelectField appearance="filter" label="Role" value={filters.role} onChange={(v) => update('role', v)} options={ROLE_OPTIONS} placeholder="Any role" />
      </FilterBar>

      <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <StatusFilter
          label="Account status"
          value={filters.accountStatus}
          onChange={(v) => update('accountStatus', v)}
          options={[
            { value: '', label: 'All' },
            { value: 'active', label: 'Active' },
            { value: 'inactive', label: 'Deactivated' },
          ]}
        />
        {success && <TransientStatus message={success} onDismiss={setSuccess} />}
      </div>

      <TableLoading loading={loading && !users.length} initialHeight={420}>{body}</TableLoading>
    </div>
  );
}
