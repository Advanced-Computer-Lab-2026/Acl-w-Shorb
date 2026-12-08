// Sprint 3 B7 (Bachleor.md): the Coordinator's results after release: the counts, every student's topic with
// filters (kept in the URL), flags for students who no longer take part or became eligible after the release, an
// Excel export, and "Change" per student: assign, move or unassign with a reason (the student and their Advisor
// are notified). The dialog offers only topics the backend would accept (open, their major, a free seat).
import { useEffect, useId, useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { AlertTriangle, Download, UserPlus } from 'lucide-react';
import { ReviewHeader, ReviewLoading, ReviewUnavailable } from '../../components/requests/RequestReview';
import { FilterBar, FilterSelect } from '../../components/requests/RequestList';
import Alert from '../../components/ui/Alert';
import Dialog from '../../components/ui/Dialog';
import TransientStatus from '../../components/ui/TransientStatus';
import { SelectField } from '../../components/ui/FormFields';
import StatTiles from '../../components/bachelor/StatTiles';
import { controlClass, fieldLabelClass, primaryButtonClass, secondaryButtonClass, textLinkClass } from '../../components/ui/oxford';
import { bachelorApi } from '../../api/bachelorApi';
import useFlash from '../../hooks/useFlash';
import { assignmentTiles, cyclePath, gpaText } from '../../constants/bachelor';
import { formatDeadline } from '../../constants/terms';
import errorMessage from '../../utils/errorMessage';
import { blobErrorMessage, saveBlobResponse } from '../../utils/downloadFile';
import '../../components/ui/RecordTable.css';
import '../../components/ui/DataCard.css';

const FILTERS = ['search', 'major', 'match', 'supervisor', 'flag'];
const MATCH_OPTIONS = [
  { value: 'ranked', label: 'Ranked' }, { value: 'proposal', label: 'Own proposal' }, { value: 'no_preference', label: 'No preference' },
  { value: 'manual', label: 'Manual' }, { value: 'unassigned', label: 'Without a topic' },
];
const FLAG_OPTIONS = [{ value: 'ineligible', label: 'No longer takes part' }, { value: 'new', label: 'Eligible after release' }];

function ChangeDialog({ row, options, onClose, onSaved, cycleId }) {
  const reasonId = useId();
  const [topicId, setTopicId] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const choices = options
    .filter((t) => t.majors.includes(row.student.major) && t.free > 0 && String(t.id) !== String(row.topic?.id)
      && (!t.reservedFor || String(t.reservedFor) === String(row.student.id)))
    .map((t) => ({ value: String(t.id), label: `${t.title} · ${t.supervisor} · ${t.free} free` }));
  const canUnassign = Boolean(row.topic);
  // Dialog handles the form submit (and preventDefault) and calls this without the event.
  const save = async () => {
    if (!topicId) { setError('Choose a topic, or "No topic" to unassign.'); return; }
    if (!reason.trim()) { setError('Give a reason: the student sees it.'); return; }
    setBusy(true);
    setError('');
    try {
      const result = await bachelorApi.changeAssignment(cycleId, row.student.id, topicId === 'none' ? null : topicId, reason.trim());
      onSaved(result);
    } catch (err) {
      setError(errorMessage(err, 'The change could not be saved.'));
      setBusy(false);
    }
  };
  return (
    <Dialog
      open
      title={row.topic ? `Change ${row.student.fullName}'s topic` : `Assign a topic to ${row.student.fullName}`}
      description={row.topic ? `Now: ${row.topic.title}` : 'They have no topic yet.'}
      busy={busy}
      onClose={onClose}
      onSubmit={save}
      footer={(
        <>
          <button type="button" onClick={onClose} disabled={busy} className={secondaryButtonClass}>Cancel</button>
          <button type="submit" disabled={busy} className={primaryButtonClass}>{busy ? 'Saving…' : 'Save change'}</button>
        </>
      )}
    >
      <div className="space-y-4">
        {row.noLongerEligible && <Alert variant="warning">{row.student.fullName} no longer takes part in this cycle, so they can only be unassigned.</Alert>}
        <SelectField
          appearance="portal"
          label="New topic"
          value={topicId}
          onChange={(v) => { setTopicId(v); setError(''); }}
          placeholder="Choose…"
          options={[...(row.noLongerEligible ? [] : choices), ...(canUnassign ? [{ value: 'none', label: 'No topic (unassign)' }] : [])]}
          hint={!row.noLongerEligible && !choices.length ? `No ${row.student.major} topic has a free seat. Raise a topic's capacity first.` : `Only open ${row.student.major} topics with a free seat are listed.`}
        />
        <div className="space-y-1">
          <label htmlFor={reasonId} className={fieldLabelClass}>Reason <span className="font-normal text-muted">(required, the student sees it)</span></label>
          <textarea id={reasonId} rows={3} maxLength={2000} value={reason} onChange={(e) => { setReason(e.target.value); setError(''); }} className={`${controlClass()} resize-y py-2.5 leading-6`} />
        </div>
        {error && <p role="alert" className="font-semibold text-maroon">{error}</p>}
      </div>
    </Dialog>
  );
}

export default function BachelorResultsPage() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const [flash, setFlash] = useFlash();
  const [state, setState] = useState({ data: null, loading: true, error: '' });
  const [attempt, setAttempt] = useState(0);
  const [editing, setEditing] = useState(null);
  const [exporting, setExporting] = useState({ busy: false, error: '' });

  useEffect(() => {
    let cancelled = false;
    bachelorApi.results(id)
      .then((data) => { if (!cancelled) setState({ data, loading: false, error: '' }); })
      .catch((err) => { if (!cancelled) setState({ data: null, loading: false, error: errorMessage(err, 'Could not load the results.') }); });
    return () => { cancelled = true; };
  }, [id, attempt]);

  const filters = Object.fromEntries(FILTERS.map((k) => [k, params.get(k) || '']));
  const setFilter = (key) => (value) => setParams((p) => { const n = new URLSearchParams(p); if (value) n.set(key, value); else n.delete(key); return n; }, { replace: true });
  const rows = useMemo(() => {
    const q = filters.search.trim().toLowerCase();
    return (state.data?.rows || []).filter((r) => (!filters.major || r.student.major === filters.major)
      && (!filters.match || (filters.match === 'unassigned' ? !r.topic : r.topic && r.matchType === filters.match))
      && (!filters.supervisor || String(r.topic?.supervisorId) === filters.supervisor)
      && (!filters.flag || (filters.flag === 'ineligible' ? r.noLongerEligible : r.eligibleAfterRelease))
      && (!q || [r.student.fullName, r.student.studentId, r.topic?.title].some((x) => x && x.toLowerCase().includes(q))));
  }, [state.data, filters.search, filters.major, filters.match, filters.supervisor, filters.flag]);

  const back = { backTo: cyclePath(id), backLabel: 'Back to the cycle' };
  if (state.loading) return <><ReviewHeader {...back} /><ReviewLoading label="Loading the results…" /></>;
  if (state.error) return <ReviewUnavailable {...back} title="Could not load the results" message={state.error} onRetry={() => { setState((s) => ({ ...s, loading: true })); setAttempt((n) => n + 1); }} />;
  const { data } = state;
  const download = async () => {
    setExporting({ busy: true, error: '' });
    try { saveBlobResponse(await bachelorApi.exportResults(id), 'bachelor-results.xlsx'); setExporting({ busy: false, error: '' }); } catch (err) { setExporting({ busy: false, error: await blobErrorMessage(err, 'Could not export the results.') }); }
  };

  return (
    <div className="min-w-0 space-y-6">
      <ReviewHeader
        {...back}
        title="Bachelor topic results"
        meta={[data.termName, `Released ${formatDeadline(data.releasedAt)}`]}
        actions={<button type="button" onClick={download} disabled={exporting.busy} className={secondaryButtonClass}><Download aria-hidden="true" className="h-4 w-4" />{exporting.busy ? 'Preparing…' : 'Export to Excel'}</button>}
      />
      {flash && <TransientStatus message={flash} onDismiss={setFlash} />}
      {exporting.error && <Alert>{exporting.error}</Alert>}
      {(data.stats.unassigned > 0 || data.stats.noLongerEligible > 0 || data.stats.eligibleAfterRelease > 0) && (
        <Alert variant="warning">
          {[
            data.stats.unassigned && `${data.stats.unassigned} without a topic`,
            data.stats.eligibleAfterRelease && `${data.stats.eligibleAfterRelease} became eligible after the release`,
            data.stats.noLongerEligible && `${data.stats.noLongerEligible} no longer ${data.stats.noLongerEligible === 1 ? 'takes' : 'take'} part`,
          ].filter(Boolean).join(' · ')}. Use “Change” on their rows.
        </Alert>
      )}
      <StatTiles label="Result counts" items={assignmentTiles(data.stats)} />
      <FilterBar
        label="Result filters"
        stretch
        search={{ value: filters.search, onChange: setFilter('search'), label: 'Search', placeholder: 'Student name, ID or topic' }}
        fields={(
          <>
            <FilterSelect label="Major" value={filters.major} placeholder="All majors" onChange={setFilter('major')} options={[{ value: 'CS', label: 'CS' }, { value: 'DMET', label: 'DMET' }]} />
            <FilterSelect label="How" value={filters.match} placeholder="All" onChange={setFilter('match')} options={MATCH_OPTIONS} />
          </>
        )}
        more={(
          <>
            <FilterSelect label="Supervisor" value={filters.supervisor} placeholder="All supervisors" onChange={setFilter('supervisor')} options={data.supervisorOptions} />
            <FilterSelect label="Needs attention" value={filters.flag} placeholder="Everyone" onChange={setFilter('flag')} options={FLAG_OPTIONS} />
          </>
        )}
        moreCount={['supervisor', 'flag'].filter((k) => filters[k]).length}
        canClear={FILTERS.some((k) => filters[k])}
        onClear={() => setParams({}, { replace: true })}
      />
      <section className="data-card record-table-surface" aria-label="Results">
        <p aria-live="polite" className="mb-3 text-sm text-muted">{rows.length} of {data.rows.length} students</p>
        <div className="relative overflow-x-auto" role="region" aria-label="Every student's topic" tabIndex={0}>
          <table className="record-table min-w-[52rem]">
            <thead><tr><th scope="col">Student</th><th scope="col">Topic</th><th scope="col">How</th><th scope="col" className="data-end">GPA used</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={String(r.student.id)}>
                  <td>
                    <span className="block font-semibold text-ink">{r.student.fullName}</span>
                    <span className="text-sm tabular-nums text-muted">{r.student.studentId} · {r.student.major}{r.student.studentType === 'advising' ? ' · advising' : ''}</span>
                    {r.noLongerEligible && <span className="mt-1 flex items-center gap-1 text-sm font-semibold text-[#9a6700]"><AlertTriangle aria-hidden="true" className="h-3.5 w-3.5" />No longer takes part</span>}
                    {r.eligibleAfterRelease && <span className="mt-1 flex items-center gap-1 text-sm font-semibold text-[#9a6700]"><UserPlus aria-hidden="true" className="h-3.5 w-3.5" />Eligible after the release</span>}
                  </td>
                  <td>{r.topic ? <><span className="block text-ink">{r.topic.title}</span><span className="text-sm text-muted">{r.topic.supervisor}</span></> : <span className="font-semibold text-maroon">No topic</span>}</td>
                  <td className="whitespace-nowrap text-ink">{r.matchLabel}{r.rankReceived ? ` (choice ${r.rankReceived})` : ''}</td>
                  <td className="data-end tabular-nums">{gpaText(r.gpaUsed)}</td>
                  <td className="data-end"><button type="button" onClick={() => setEditing(r)} className={`${textLinkClass} !min-h-9`}>Change<span className="sr-only"> {r.student.fullName}&apos;s topic</span></button></td>
                </tr>
              ))}
              {!rows.length && <tr><td colSpan={5} className="text-muted">No students match these filters.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
      {editing && (
        <ChangeDialog
          row={editing}
          options={data.topicOptions}
          cycleId={id}
          onClose={() => setEditing(null)}
          onSaved={(result) => { setEditing(null); setFlash(result.message); setState((s) => ({ ...s, data: result.results })); }}
        />
      )}
    </div>
  );
}
