// Sprint 3 B5 (Bachleor.md): the Coordinator's review queue for one cycle's topic proposals. Laid out like the other
// request lists (status row, search, the shared request table); pending proposals come first. Filters are kept in
// the URL so the review page's back link returns to the same view.
import { useEffect, useState } from 'react';
import { useLocation, useParams, useSearchParams } from 'react-router-dom';
import { ReviewHeader } from '../../components/requests/RequestReview';
import {
  FilterBar, FilterSelect, RequestTable, StatusFilter,
} from '../../components/requests/RequestList';
import { bachelorApi } from '../../api/bachelorApi';
import { cyclePath } from '../../constants/bachelor';
import { formatDeadline } from '../../constants/terms';
import errorMessage from '../../utils/errorMessage';

const STATUSES = [
  { value: 'pending', label: 'Pending' }, { value: 'accepted', label: 'Accepted' }, { value: 'rejected', label: 'Rejected' },
  { value: 'withdrawn', label: 'Withdrawn' }, { value: 'revoked', label: 'Revoked' }, { value: '', label: 'All' },
];

export default function BachelorProposalsPage() {
  const { id: cycleId } = useParams();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const status = params.has('status') ? params.get('status') : 'pending';
  const search = params.get('search') || '';
  const major = params.get('major') || '';
  const [state, setState] = useState({ data: null, loading: true, error: '' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      bachelorApi.listProposals(cycleId, { status: status || undefined, search: search || undefined, major: major || undefined })
        .then((data) => { if (!cancelled) setState({ data, loading: false, error: '' }); })
        .catch((err) => { if (!cancelled) setState((s) => ({ ...s, loading: false, error: errorMessage(err, 'Could not load the proposals.') })); });
    }, search ? 250 : 0); // wait for typing to pause
    return () => { cancelled = true; clearTimeout(timer); };
  }, [cycleId, status, search, major, attempt]);

  const set = (key) => (value) => setParams((p) => {
    const next = new URLSearchParams(p);
    next.set('status', key === 'status' ? value : status);
    if (key !== 'status') { if (value) next.set(key, value); else next.delete(key); }
    return next;
  }, { replace: true });

  const counts = state.data?.counts || {};
  const rows = (state.data?.proposals || []).map((p) => ({
    id: p.id,
    to: `/bachelor/proposals/${p.id}`,
    state: { listSearch: location.search },
    student: { name: p.student.fullName, studentId: `${p.student.studentId} · ${p.major}` },
    request: { title: p.title, detail: `${p.supervisor?.fullName || 'No supervisor'} · ${p.typeLabel}` },
    submitted: formatDeadline(p.submittedAt),
    status: { value: p.status, label: p.statusLabel },
    openLabel: 'review the proposal',
  }));

  return (
    <div className="min-w-0 space-y-6">
      <ReviewHeader
        backTo={cyclePath(cycleId)}
        backLabel={`Back to ${state.data?.termName || 'the cycle'}`}
        title="Topic proposals"
        meta={[state.data?.termName, state.data && `${counts.pending ?? 0} waiting for a decision`]}
      />
      <FilterBar
        label="Proposal filters"
        stretch
        status={<StatusFilter label="Status" value={status} onChange={set('status')} options={STATUSES.map((s) => ({ ...s, label: s.value ? `${s.label} (${counts[s.value] ?? 0})` : s.label }))} />}
        search={{ value: search, onChange: set('search'), label: 'Search', placeholder: 'Title, student name or ID' }}
        fields={<FilterSelect label="Major" value={major} placeholder="All majors" onChange={set('major')} options={[{ value: 'CS', label: 'CS' }, { value: 'DMET', label: 'DMET' }]} />}
        canClear={Boolean(search || major)}
        onClear={() => setParams({ status }, { replace: true })}
      />
      <RequestTable
        caption="Topic proposals"
        rows={rows}
        loading={state.loading}
        error={state.error}
        onRetry={() => { setState((s) => ({ ...s, loading: true, error: '' })); setAttempt((n) => n + 1); }}
        empty={status === 'pending' && !search && !major ? 'No proposals are waiting for a decision.' : 'No proposals match these filters.'}
        requestHeading="Proposal"
        showAdvisor={false}
        count={rows.length}
        noun="proposal"
      />
    </div>
  );
}
