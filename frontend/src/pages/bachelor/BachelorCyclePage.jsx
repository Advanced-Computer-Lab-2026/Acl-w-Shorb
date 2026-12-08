// Sprint 3 B1, B2 (Bachleor.md): one bachelor cycle. Its stage and dates (timeline), who takes part, its settings,
// then its topics (search and filters kept in the URL). The Coordinator edits dates, publishes or deletes a draft;
// Coordinator and Administrator add and manage topics. Actions follow the permissions the backend sends.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Download, FileSpreadsheet, Plus, Send, Trash2 } from 'lucide-react';
import {
  Fact, Facts, RecordRow, RecordSheet, ReviewHeader, ReviewLoading, ReviewUnavailable,
} from '../../components/requests/RequestReview';
import { FilterBar, FilterSelect } from '../../components/requests/RequestList';
import Alert from '../../components/ui/Alert';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import TransientStatus from '../../components/ui/TransientStatus';
import CycleTimeline from '../../components/bachelor/CycleTimeline';
import TopicsTable from '../../components/bachelor/TopicsTable';
import ImportTopicsDialog from '../../components/bachelor/ImportTopicsDialog';
import { primaryButtonClass, secondaryButtonClass, textLinkClass } from '../../components/ui/oxford';
import { bachelorApi } from '../../api/bachelorApi';
import useAuth from '../../context/useAuth';
import useFlash from '../../hooks/useFlash';
import { ROLES } from '../../constants/roles';
import {
  LOCATION_OPTIONS, STAGE_EXPLANATIONS, TOPIC_STATUS_LABELS, TYPE_OPTIONS, optionLabel, seatsText,
} from '../../constants/bachelor';
import { formatDeadline } from '../../constants/terms';
import errorMessage from '../../utils/errorMessage';
import { blobErrorMessage, saveBlobResponse } from '../../utils/downloadFile';

const FILTERS = ['search', 'status', 'major', 'type', 'location', 'supervisor'];
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function useCycle(id) {
  const [state, setState] = useState({ cycle: null, topics: [], loading: true, error: '' });
  const load = useCallback(async ({ quiet = false } = {}) => {
    if (!quiet) setState((s) => ({ ...s, loading: true, error: '' }));
    try {
      const [cycle, list] = await Promise.all([bachelorApi.getCycle(id), bachelorApi.listTopics(id)]);
      setState({ cycle, topics: list.topics, loading: false, error: '' });
    } catch (err) {
      setState((s) => ({ ...s, loading: false, error: errorMessage(err, 'Could not load the cycle.'), notFound: err.response?.status === 404 }));
    }
  }, [id]);
  // The first load starts in the loading state already, so it fetches quietly (no state change before the request).
  useEffect(() => { load({ quiet: true }); }, [load]);
  return { ...state, reload: load };
}

export default function BachelorCyclePage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const coordinator = user?.role === ROLES.COORDINATOR;
  const { cycle, topics, loading, error, notFound, reload } = useCycle(id);
  const [flash, setFlash] = useFlash();
  const [params, setParams] = useSearchParams();
  const [confirm, setConfirm] = useState(null); // 'publish' | 'delete'
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [exportMessage, setExportMessage] = useState({ ok: '', error: '' });

  const filters = Object.fromEntries(FILTERS.map((key) => [key, params.get(key) || '']));
  const setFilter = (key) => (value) => setParams((p) => {
    const next = new URLSearchParams(p);
    if (value) next.set(key, value); else next.delete(key);
    return next;
  }, { replace: true });
  const hasFilters = FILTERS.some((key) => filters[key]);

  const supervisors = useMemo(() => {
    const seen = new Map();
    topics.forEach((t) => { if (t.supervisor) seen.set(String(t.supervisor.id), t.supervisor.fullName); });
    return [...seen].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label));
  }, [topics]);

  const shown = useMemo(() => {
    const q = filters.search.trim().toLowerCase();
    return topics.filter((t) => (!filters.status || t.status === filters.status)
      && (!filters.major || t.majors.includes(filters.major))
      && (!filters.type || t.type === filters.type)
      && (!filters.location || t.location === filters.location)
      && (!filters.supervisor || String(t.supervisor?.id) === filters.supervisor)
      && (!q || [t.title, t.description, t.partner, t.supervisor?.fullName, t.coSupervisor?.fullName, ...t.skills]
        .some((text) => text && text.toLowerCase().includes(q))));
  }, [topics, filters.search, filters.status, filters.major, filters.type, filters.location, filters.supervisor]);

  if (loading && !cycle) return <><ReviewHeader backTo="/bachelor/cycles" backLabel="Back to bachelor cycles" /><ReviewLoading label="Loading the cycle…" /></>;
  if (error && !cycle) {
    return <ReviewUnavailable backTo="/bachelor/cycles" backLabel="Back to bachelor cycles" title={notFound ? 'Cycle not found' : 'Could not load the cycle'} message={notFound ? 'The link may be wrong, or the draft cycle was deleted.' : error} onRetry={notFound ? undefined : reload} />;
  }

  const p = cycle.permissions;
  const released = cycle.stage === 'released';
  const counts = cycle.counts || {};
  const run = async (action) => {
    setBusy(true);
    setActionError('');
    try {
      if (action === 'publish') {
        const result = await bachelorApi.publishCycle(cycle.id);
        setConfirm(null);
        setFlash(result.message);
        await reload({ quiet: true });
      } else {
        const result = await bachelorApi.deleteCycle(cycle.id);
        navigate('/bachelor/cycles', { replace: true, state: { flash: result.message } });
      }
    } catch (err) {
      setActionError(errorMessage(err, `Could not ${action} the cycle.`));
    } finally {
      setBusy(false);
    }
  };

  // B4: the table's filters go to the server, so the file holds exactly the rows shown.
  const exportTopics = async () => {
    setExporting(true);
    setExportMessage({ ok: '', error: '' });
    try {
      const query = Object.fromEntries(FILTERS.filter((key) => filters[key]).map((key) => [key, filters[key]]));
      const name = saveBlobResponse(await bachelorApi.exportTopics(cycle.id, query), 'bachelor-topics.xlsx');
      setExportMessage({ ok: `Downloaded ${shown.length} ${shown.length === 1 ? 'topic' : 'topics'} as ${name}.`, error: '' });
    } catch (err) {
      setExportMessage({ ok: '', error: await blobErrorMessage(err, 'Could not export the topics.') });
    } finally {
      setExporting(false);
    }
  };

  const openTopics = counts.topics?.open ?? 0;
  const actions = (
    <>
      {coordinator && p.canEdit && <button type="button" onClick={() => navigate(`/bachelor/cycles/${cycle.id}/edit`)} className={secondaryButtonClass}>Edit dates</button>}
      {coordinator && p.canPublish && (
        <button type="button" onClick={() => { setActionError(''); setConfirm('publish'); }} className={primaryButtonClass}><Send aria-hidden="true" className="h-4 w-4" />Publish</button>
      )}
    </>
  );

  return (
    <div className="min-w-0 space-y-6">
      <ReviewHeader
        backTo="/bachelor/cycles"
        backLabel="Back to bachelor cycles"
        title={`${cycle.term.name} bachelor topics`}
        meta={[plural(openTopics, 'open topic'), `${seatsText(counts.topics?.openSeats ?? 0)}`, plural(counts.students?.total ?? 0, 'student')]}
        status={{ value: cycle.stage, label: cycle.stageLabel }}
        actions={actions}
      />
      {flash && <TransientStatus message={flash} onDismiss={setFlash} />}
      <Alert variant={cycle.stage === 'closed' ? 'warning' : 'notice'}>
        {STAGE_EXPLANATIONS[cycle.stage]}
        {!coordinator && ' Only the Coordinator changes the cycle\'s dates.'}
      </Alert>

      <RecordSheet>
        <RecordRow label="Dates">
          <CycleTimeline cycle={cycle} />
        </RecordRow>
        <RecordRow label="Students">
          <Facts>
            <Fact label="Normal students"><span className="tabular-nums">{counts.students?.normal ?? 0}</span> <span className="text-muted">in semester 7</span></Fact>
            <Fact label="Advising students"><span className="tabular-nums">{counts.students?.advising ?? 0}</span> <span className="text-muted">with the bachelor project added by their Advisor</span></Fact>
            <Fact label="Rankings saved"><span className="tabular-nums">{counts.rankings ?? 0}</span></Fact>
          </Facts>
        </RecordRow>
        <RecordRow label="Settings">
          <Facts>
            <Fact label="Topics to rank"><span className="tabular-nums">{cycle.rankCount}</span></Fact>
            <Fact label="Supervisor limit">{cycle.maxStudentsPerSupervisor ? `${cycle.maxStudentsPerSupervisor} students per supervisor` : 'No limit'}</Fact>
            <Fact label="Published">{cycle.publishedAt ? `${formatDeadline(cycle.publishedAt)}${cycle.publishedBy ? ` by ${cycle.publishedBy.fullName}` : ''}` : <span className="text-muted">Not yet</span>}</Fact>
          </Facts>
        </RecordRow>
        {coordinator && cycle.publishedAt && (
          <RecordRow label="Proposals">
            <p className="flex flex-wrap items-center gap-x-6 gap-y-2 text-ink">
              <span>
                <span className="font-semibold tabular-nums">{counts.proposals?.pending ?? 0}</span> waiting for a decision
                <span className="text-muted"> · {counts.proposals?.accepted ?? 0} accepted · {counts.proposals?.rejected ?? 0} rejected</span>
              </span>
              <Link to={`/bachelor/cycles/${cycle.id}/proposals`} className={textLinkClass}>Review proposals</Link>
            </p>
          </RecordRow>
        )}
        {coordinator && (p.canPreview || p.hasResults) && (
          <RecordRow label="Release">
            {p.hasResults ? (
              <p className="flex flex-wrap items-center gap-x-6 gap-y-2 text-ink">
                <span>Released {formatDeadline(cycle.releasedAt)}.</span>
                <Link to={`/bachelor/cycles/${cycle.id}/results`} className={textLinkClass}>Open results</Link>
              </p>
            ) : (
              <div className="space-y-1">
                <p className="flex flex-wrap items-center gap-x-6 gap-y-2 text-ink">
                  <span>Topics are assigned and released automatically on {formatDeadline(cycle.releaseAt)}.</span>
                  <Link to={`/bachelor/cycles/${cycle.id}/preview`} className={textLinkClass}>{p.canRelease ? 'Preview and release now' : 'Preview the assignment'}</Link>
                </p>
                {!p.canRelease && <p className="text-sm text-muted">Release now becomes available after the ranking deadline.</p>}
              </div>
            )}
          </RecordRow>
        )}
        {coordinator && p.canDelete && (
          <RecordRow label="Draft">
            <p className="flex flex-wrap items-center gap-x-4 text-muted">
              Created by mistake? A draft cycle can be deleted with its topics.
              <button type="button" onClick={() => { setActionError(''); setConfirm('delete'); }} className={`${textLinkClass} !text-maroon`}><Trash2 aria-hidden="true" className="h-4 w-4" />Delete draft cycle</button>
            </p>
          </RecordRow>
        )}
      </RecordSheet>

      <section aria-labelledby="topics-title" className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 id="topics-title" className="font-serif text-2xl font-semibold text-ink">Topics</h2>
          <div className="flex flex-wrap gap-3">
            {topics.length > 0 && (
              <button type="button" onClick={exportTopics} disabled={exporting || !shown.length} className={secondaryButtonClass}>
                <Download aria-hidden="true" className="h-4 w-4" />{exporting ? 'Preparing…' : 'Export to Excel'}
              </button>
            )}
            {p.canAddTopics && (
              <button type="button" onClick={() => setImporting(true)} className={secondaryButtonClass}><FileSpreadsheet aria-hidden="true" className="h-4 w-4" />Import from Excel</button>
            )}
            {p.canAddTopics && (
              <button type="button" onClick={() => navigate(`/bachelor/cycles/${cycle.id}/topics/new`)} className={primaryButtonClass}><Plus aria-hidden="true" className="h-4 w-4" />New topic</button>
            )}
          </div>
        </div>
        {exportMessage.ok && <p role="status" className="font-semibold text-emerald-800">{exportMessage.ok}</p>}
        {exportMessage.error && <Alert>{exportMessage.error}</Alert>}
        {topics.length > 0 && (
          <FilterBar
            label="Topic filters"
            stretch
            search={{ value: filters.search, onChange: setFilter('search'), label: 'Search topics', placeholder: 'Title, skill, supervisor or partner' }}
            fields={(
              <>
                <FilterSelect label="Status" value={filters.status} placeholder="All statuses" onChange={setFilter('status')} options={Object.entries(TOPIC_STATUS_LABELS).map(([value, label]) => ({ value, label }))} />
                <FilterSelect label="Major" value={filters.major} placeholder="All majors" onChange={setFilter('major')} options={[{ value: 'CS', label: 'CS' }, { value: 'DMET', label: 'DMET' }]} />
              </>
            )}
            more={(
              <>
                <FilterSelect label="Supervisor" value={filters.supervisor} placeholder="All supervisors" onChange={setFilter('supervisor')} options={supervisors} />
                <FilterSelect label="Type" value={filters.type} placeholder="All types" onChange={setFilter('type')} options={TYPE_OPTIONS} />
                <FilterSelect label="Location" value={filters.location} placeholder="All locations" onChange={setFilter('location')} options={LOCATION_OPTIONS} />
              </>
            )}
            moreCount={['supervisor', 'type', 'location'].filter((key) => filters[key]).length}
            chips={[
              filters.supervisor && { key: 'supervisor', label: `Supervisor: ${supervisors.find((s) => s.value === filters.supervisor)?.label || 'selected'}`, onRemove: () => setFilter('supervisor')('') },
              filters.type && { key: 'type', label: `Type: ${optionLabel(TYPE_OPTIONS, filters.type)}`, onRemove: () => setFilter('type')('') },
              filters.location && { key: 'location', label: `Location: ${optionLabel(LOCATION_OPTIONS, filters.location)}`, onRemove: () => setFilter('location')('') },
            ].filter(Boolean)}
            canClear={hasFilters}
            onClear={() => setParams({}, { replace: true })}
          />
        )}
        {!topics.length ? (
          <p className="flex flex-wrap items-center gap-x-3 text-muted">
            No topics yet.
            {p.canAddTopics && <button type="button" onClick={() => navigate(`/bachelor/cycles/${cycle.id}/topics/new`)} className={textLinkClass}>Add the first topic</button>}
          </p>
        ) : !shown.length ? (
          <p className="flex flex-wrap items-center gap-x-3 text-muted">
            No topics match these filters.
            <button type="button" onClick={() => setParams({}, { replace: true })} className={textLinkClass}>Clear filters</button>
          </p>
        ) : <TopicsTable topics={shown} released={released} />}
      </section>

      {importing && (
        <ImportTopicsDialog
          cycleId={cycle.id}
          onClose={() => setImporting(false)}
          onImported={async (message) => { setImporting(false); setFlash(message); await reload({ quiet: true }); }}
        />
      )}
      <ConfirmDialog
        open={confirm === 'publish'}
        title={`Publish the ${cycle.term.name} cycle?`}
        confirmLabel="Publish"
        confirmVariant="primary"
        icon={Send}
        loading={busy}
        error={actionError}
        onConfirm={() => run('publish')}
        onCancel={() => setConfirm(null)}
      >
        <p>Students will see it from {formatDeadline(cycle.opensAt)}. {openTopics ? `${plural(openTopics, 'open topic')} will be visible to them.` : 'It has no open topics yet; you can keep adding topics after publishing.'}</p>
        <p className="mt-2 text-muted">A published cycle can't be deleted.</p>
      </ConfirmDialog>
      <ConfirmDialog
        open={confirm === 'delete'}
        title={`Delete the ${cycle.term.name} draft cycle?`}
        confirmLabel="Delete cycle"
        loading={busy}
        error={actionError}
        onConfirm={() => run('delete')}
        onCancel={() => setConfirm(null)}
      >
        <p>{counts.topics?.total ? `Its ${plural(counts.topics.total, 'topic')} will be deleted too. ` : ''}This can't be undone.</p>
      </ConfirmDialog>
    </div>
  );
}
