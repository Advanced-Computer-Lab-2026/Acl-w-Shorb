// Sprint 3 B4 (Bachleor.md): an eligible student browses the open topics of their major. Search and filters work
// instantly and are kept in the URL; "Export to Excel" downloads exactly what is shown (the server applies the
// same filters). Each topic opens its own page.
import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { Download, Users } from 'lucide-react';
import PageShell from '../../components/PageShell';
import Alert from '../../components/ui/Alert';
import { FilterBar, FilterSelect } from '../../components/requests/RequestList';
import { secondaryButtonClass, textLinkClass } from '../../components/ui/oxford';
import { bachelorApi } from '../../api/bachelorApi';
import {
  LOCATION_OPTIONS, SORT_OPTIONS, TYPE_OPTIONS, optionLabel, seatsText, shortStanding,
} from '../../constants/bachelor';
import errorMessage from '../../utils/errorMessage';
import { blobErrorMessage, saveBlobResponse } from '../../utils/downloadFile';
import '../../components/ui/DataCard.css';

const FILTERS = ['search', 'type', 'location', 'supervisor', 'sort'];
const popularity = (t) => t.demand.firstChoice * 1000 + t.demand.anywhere; // same order as the server's export

function TopicCard({ topic, listSearch }) {
  return (
    <li className="relative border-b border-rule px-4 py-4 last:border-b-0 hover:bg-indigo-50 focus-within:bg-indigo-50 sm:px-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 className="min-w-0 text-[17px] font-semibold leading-snug text-ink">
          <Link
            to={`/student/bachelor/topics/${topic.id}`}
            state={{ listSearch }}
            className="after:absolute after:inset-0 after:content-[''] hover:underline hover:underline-offset-4 focus-visible:outline-none focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-indigo-600"
          >
            {topic.title}
          </Link>
        </h2>
        <p className="text-sm tabular-nums text-muted">
          {seatsText(topic.capacity)} · <span className="tabular-nums">{topic.demand.firstChoice}</span> first {topic.demand.firstChoice === 1 ? 'choice' : 'choices'}
        </p>
      </div>
      <p className="mt-1 text-sm text-ink">
        {topic.supervisor?.fullName}{topic.coSupervisor && <span className="text-muted"> with {topic.coSupervisor.fullName}</span>}
        <span className="text-muted"> · {topic.typeLabel} · {topic.locationLabel}{topic.partner ? ` · ${topic.partner}` : ''}</span>
      </p>
      <p className="mt-2 line-clamp-2 max-w-4xl text-sm text-muted">{topic.description}</p>
      {(topic.skills.length > 0 || topic.recommendedCourses.length > 0) && (
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          {topic.skills.length > 0 && (
            <ul className="flex flex-wrap gap-1.5" aria-label="Skills">
              {topic.skills.map((s) => <li key={s} className="rounded-sm border border-rule bg-white px-1.5 py-0.5 text-xs text-ink">{s}</li>)}
            </ul>
          )}
          {topic.recommendedCourses.length > 0 && (
            <span className="text-muted">
              Recommended: {topic.recommendedCourses.map((c, i) => (
                <span key={c.id}>
                  {i > 0 && ' · '}
                  {c.code} <span className={c.standing.status === 'passed' ? 'font-semibold text-emerald-800' : ''}>{shortStanding(c.standing)}</span>
                </span>
              ))}
            </span>
          )}
        </div>
      )}
    </li>
  );
}

export default function BachelorTopicsPage() {
  const [params, setParams] = useSearchParams();
  const { search: listSearch } = useLocation();
  const [state, setState] = useState({ data: null, loading: true, error: '', status: null });
  const [attempt, setAttempt] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [exportMessage, setExportMessage] = useState({ ok: '', error: '' });

  useEffect(() => {
    let cancelled = false;
    bachelorApi.studentTopics()
      .then((data) => { if (!cancelled) setState({ data, loading: false, error: '', status: null }); })
      .catch((err) => { if (!cancelled) setState({ data: null, loading: false, error: errorMessage(err, 'Could not load the topics.'), status: err.response?.status }); });
    return () => { cancelled = true; };
  }, [attempt]);

  const filters = Object.fromEntries(FILTERS.map((key) => [key, params.get(key) || '']));
  const setFilter = (key) => (value) => setParams((p) => {
    const next = new URLSearchParams(p);
    if (value) next.set(key, value); else next.delete(key);
    return next;
  }, { replace: true });
  const hasFilters = ['search', 'type', 'location', 'supervisor'].some((key) => filters[key]);

  const shown = useMemo(() => {
    const topics = state.data?.topics || [];
    const q = filters.search.trim().toLowerCase();
    const list = topics.filter((t) => (!filters.type || t.type === filters.type)
      && (!filters.location || t.location === filters.location)
      && (!filters.supervisor || String(t.supervisor?.id) === filters.supervisor)
      && (!q || [t.title, t.description, t.partner, t.supervisor?.fullName, ...t.skills].some((x) => x && x.toLowerCase().includes(q))));
    if (filters.sort === 'popular') return [...list].sort((a, b) => popularity(b) - popularity(a));
    if (filters.sort === 'least_popular') return [...list].sort((a, b) => popularity(a) - popularity(b));
    return list;
  }, [state.data, filters.search, filters.type, filters.location, filters.supervisor, filters.sort]);

  const download = async () => {
    setExporting(true);
    setExportMessage({ ok: '', error: '' });
    try {
      const query = Object.fromEntries(FILTERS.filter((key) => filters[key]).map((key) => [key, filters[key]]));
      const name = saveBlobResponse(await bachelorApi.exportStudentTopics(query), 'bachelor-topics.xlsx');
      setExportMessage({ ok: `Downloaded ${shown.length} ${shown.length === 1 ? 'topic' : 'topics'} as ${name}.`, error: '' });
    } catch (err) {
      setExportMessage({ ok: '', error: await blobErrorMessage(err, 'Could not export the topics.') });
    } finally {
      setExporting(false);
    }
  };

  let body;
  if (state.loading) body = <p role="status" className="text-muted">Loading topics…</p>;
  else if (state.error) {
    // 403/404 carry the reason (not eligible, not open yet, none published): no retry, a way back instead.
    body = state.status === 403 || state.status === 404 ? (
      <Alert variant="notice">{state.error} <Link to="/student/bachelor" className="font-semibold text-indigo-600 underline underline-offset-4">Back to bachelor topics</Link></Alert>
    ) : (
      <p role="alert" className="flex flex-wrap items-center gap-x-3 text-maroon">
        {state.error}
        <button type="button" onClick={() => { setState((s) => ({ ...s, loading: true })); setAttempt((n) => n + 1); }} className={textLinkClass}>Try again</button>
      </p>
    );
  } else {
    const { data } = state;
    body = (
      <div className="space-y-4">
        <FilterBar
          label="Topic filters"
          stretch
          search={{ value: filters.search, onChange: setFilter('search'), label: 'Search topics', placeholder: 'Title, skill, supervisor or partner' }}
          fields={(
            <>
              <FilterSelect label="Type" value={filters.type} placeholder="All types" onChange={setFilter('type')} options={TYPE_OPTIONS} />
              <FilterSelect label="Sort" value={filters.sort} placeholder="Title (A–Z)" onChange={setFilter('sort')} options={SORT_OPTIONS.filter((o) => o.value !== 'title')} />
            </>
          )}
          more={(
            <>
              <FilterSelect label="Supervisor" value={filters.supervisor} placeholder="All supervisors" onChange={setFilter('supervisor')} options={data.supervisorOptions} />
              <FilterSelect label="Location" value={filters.location} placeholder="All locations" onChange={setFilter('location')} options={LOCATION_OPTIONS} />
            </>
          )}
          moreCount={['supervisor', 'location'].filter((key) => filters[key]).length}
          chips={[
            filters.supervisor && { key: 'supervisor', label: `Supervisor: ${optionLabel(data.supervisorOptions, filters.supervisor)}`, onRemove: () => setFilter('supervisor')('') },
            filters.location && { key: 'location', label: `Location: ${optionLabel(LOCATION_OPTIONS, filters.location)}`, onRemove: () => setFilter('location')('') },
          ].filter(Boolean)}
          canClear={hasFilters}
          onClear={() => setParams(filters.sort ? { sort: filters.sort } : {}, { replace: true })}
        />
        {exportMessage.ok && <p role="status" className="font-semibold text-emerald-800">{exportMessage.ok}</p>}
        {exportMessage.error && <Alert>{exportMessage.error}</Alert>}
        {!data.topics.length ? (
          <p className="text-muted">No topics are open for your major yet.</p>
        ) : !shown.length ? (
          <p className="flex flex-wrap items-center gap-x-3 text-muted">
            No topics match these filters.
            <button type="button" onClick={() => setParams({}, { replace: true })} className={textLinkClass}>Clear filters</button>
          </p>
        ) : (
          <section className="data-card !p-0" aria-label="Topics">
            <p aria-live="polite" className="border-b border-rule px-4 py-3 text-sm text-muted sm:px-5">
              {shown.length} of {data.topics.length} {data.topics.length === 1 ? 'topic' : 'topics'}
            </p>
            <ul>{shown.map((topic) => <TopicCard key={topic.id} topic={topic} listSearch={listSearch} />)}</ul>
          </section>
        )}
      </div>
    );
  }

  return (
    <PageShell
      title="Browse topics"
      backTo="/student/bachelor"
      backLabel="Back to bachelor topics"
      description={state.data?.cycle ? `${state.data.cycle.term.name} bachelor topics open to your major.` : undefined}
      actions={state.data?.topics?.length > 0 && (
        <button type="button" onClick={download} disabled={exporting || !shown.length} className={secondaryButtonClass}>
          <Download aria-hidden="true" className="h-4 w-4" />{exporting ? 'Preparing…' : 'Export to Excel'}
        </button>
      )}
    >
      {body}
      {state.data && state.data.topics.length > 0 && (
        <p className="flex items-center gap-2 text-sm text-muted">
          <Users aria-hidden="true" className="h-4 w-4" />
          “First choices” counts the students who put a topic first in their ranking.
        </p>
      )}
    </PageShell>
  );
}
