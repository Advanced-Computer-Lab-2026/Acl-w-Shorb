// Req 10: Administrator activates or deactivates any user account (students and staff).
// Deactivation blocks login only; nothing is deleted. Admins can't change their own account.
import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle, CheckCircle2, Loader2, RotateCcw, RotateCw, Search, UsersRound,
} from 'lucide-react';
import { userApi } from '../../api/userApi';
import AccountStatusToggle from '../../components/AccountStatusToggle';
import Alert from '../../components/ui/Alert';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import EmptyState from '../../components/ui/EmptyState';
import { inputClass } from '../../components/offerings/fieldStyles';
import { ROLE_LABELS } from '../../constants/roles';
import errorMessage from '../../utils/errorMessage';

const ROLE_OPTIONS = Object.entries(ROLE_LABELS).map(([value, label]) => ({ value, label }));
const STATUS_OPTIONS = [{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Deactivated' }];
const EMPTY_FILTERS = { search: '', role: '', accountStatus: '' };

export default function UserAccountsPage() {
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [query, setQuery] = useState(EMPTY_FILTERS); // debounced copy sent to the API
  const [result, setResult] = useState({ loading: true, users: [], error: '' });
  const [attempt, setAttempt] = useState(0);
  const [success, setSuccess] = useState('');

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

  const update = (name, value) => { setResult((r) => ({ ...r, loading: true })); setFilters((f) => ({ ...f, [name]: value })); };
  const hasFilters = Object.values(filters).some(Boolean);
  const reset = () => { setResult((r) => ({ ...r, loading: true })); setFilters(EMPTY_FILTERS); };
  const retry = () => { setResult({ loading: true, users: [], error: '' }); setAttempt((n) => n + 1); };

  const changed = useCallback((id, status, message) => {
    setResult((r) => ({ ...r, users: r.users.map((u) => (u.id === id ? { ...u, accountStatus: status } : u)) }));
    setSuccess(message);
  }, []);

  const { users, loading, error } = result;

  return (
    <div className="space-y-6">
      <div className="max-w-2xl">
        <h1 className="text-3xl font-bold text-gray-900">User Accounts</h1>
        <p className="mt-2 text-gray-500">Activate or deactivate any account. A deactivated user can’t log in, but their academic, scheduling and audit history is kept.</p>
      </div>

      <Alert variant="success" icon={CheckCircle2}>{success}</Alert>

      <section aria-label="User accounts" className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
        <div className="space-y-4 border-b border-gray-100 p-4 sm:p-5">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
            <div className="relative flex-1">
              <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
              <input
                type="search"
                aria-label="Search accounts by name, GUC email or student ID"
                placeholder="Search by full name, GUC email or student ID"
                className={`${inputClass()} pl-9`}
                value={filters.search}
                onChange={(e) => update('search', e.target.value)}
              />
            </div>
            <select aria-label="Filter by role" className={`${inputClass()} lg:w-48`} value={filters.role} onChange={(e) => update('role', e.target.value)}>
              <option value="">All roles</option>
              {ROLE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
            <select aria-label="Filter by account status" className={`${inputClass()} lg:w-48`} value={filters.accountStatus} onChange={(e) => update('accountStatus', e.target.value)}>
              <option value="">All statuses</option>
              {STATUS_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
            <div className="shrink-0"><Button variant="secondary" icon={RotateCcw} onClick={reset} disabled={!hasFilters}>Reset</Button></div>
          </div>
          <p className="flex min-h-5 items-center text-sm text-gray-500" aria-live="polite">
            {!error && (loading
              ? <><Loader2 aria-hidden="true" className="mr-1 inline h-4 w-4 animate-spin text-indigo-600" /> Loading accounts...</>
              : `${users.length} account${users.length === 1 ? '' : 's'}${hasFilters ? ` match${users.length === 1 ? 'es' : ''} your search` : ''}`)}
          </p>
        </div>

        <div className="p-4 sm:p-5">
          {error ? (
            <div className="space-y-4">
              <Alert icon={AlertCircle}>{error}</Alert>
              <Button variant="secondary" icon={RotateCw} onClick={retry}>Try again</Button>
            </div>
          ) : !loading && users.length === 0 ? (
            <EmptyState
              icon={UsersRound}
              title={hasFilters ? 'No accounts match your search' : 'No accounts yet'}
              description={hasFilters ? 'Try a different name, email or filter.' : undefined}
              action={hasFilters ? <Button variant="secondary" icon={RotateCcw} onClick={reset}>Reset filters</Button> : undefined}
            />
          ) : (
            <div className={`overflow-x-auto rounded-xl border border-gray-200 ${loading ? 'opacity-60' : ''}`}>
              <table className="w-full min-w-[48rem] text-left text-sm">
                <thead className="bg-gray-50 text-xs uppercase tracking-wider text-gray-500">
                  <tr>
                    <th scope="col" className="px-5 py-3 font-semibold">Full name</th>
                    <th scope="col" className="px-5 py-3 font-semibold">GUC email</th>
                    <th scope="col" className="px-5 py-3 font-semibold">Role</th>
                    <th scope="col" className="px-5 py-3 font-semibold">Account status</th>
                    <th scope="col" className="px-5 py-3 text-right font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td className="px-5 py-3">
                        <p className="break-words font-medium text-gray-900">{u.fullName}</p>
                        {u.studentId && <p className="text-xs text-gray-500">{u.studentId}{u.studentType ? ` · ${u.studentType} student` : ''}</p>}
                      </td>
                      <td className="break-all px-5 py-3 text-gray-600">{u.email}</td>
                      <td className="px-5 py-3 text-gray-700">{ROLE_LABELS[u.role] || u.role}</td>
                      <td className="px-5 py-3"><Badge color={u.accountStatus === 'active' ? 'green' : 'red'}>{u.accountStatus === 'active' ? 'Active' : 'Deactivated'}</Badge></td>
                      <td className="px-5 py-3 text-right">
                        {u.isSelf
                          ? <span className="text-xs text-gray-500">Your account</span>
                          : <AccountStatusToggle compact account={u} onChanged={(status, message) => changed(u.id, status, message)} />}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
