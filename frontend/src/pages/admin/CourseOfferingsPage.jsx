// Req 23: Administrator views the course offerings of an academic term and opens one for its details.
// Req 22: creates an offering. Req 27: publishes / unpublishes offerings for the term.
import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Plus, Search, CalendarRange, Layers, Loader2, RotateCw, Send, EyeOff, X, CheckCircle2, AlertTriangle, AlertCircle, Lock, FilterX, Copy,
} from 'lucide-react';
import Button from '../../components/ui/Button';
import Alert from '../../components/ui/Alert';
import ProblemAlert from '../../components/ui/ProblemAlert';
import EmptyState from '../../components/ui/EmptyState';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import OfferingsTable from '../../components/offerings/OfferingsTable';
import CreateOfferingDialog from '../../components/offerings/CreateOfferingDialog';
import DuplicateOfferingsDialog from '../../components/offerings/DuplicateOfferingsDialog';
import { inputClass } from '../../components/offerings/fieldStyles';
import useCourseOfferings from '../../hooks/useCourseOfferings';
import { courseOfferingApi } from '../../api/courseOfferingApi';
import { toProblem } from '../../utils/errorMessage';
import { ELIGIBLE_MAJORS, SEMESTERS } from '../../constants/courseOfferings';

const STATUS_TABS = [
  { value: '', label: 'All' },
  { value: 'draft', label: 'Drafts' },
  { value: 'published', label: 'Published' },
];

const termOptionLabel = (t) => `${t.name}${t.isCurrent ? ' (current)' : ''}${t.isEnded ? ' (ended)' : ''}`;

function BulkFeedback({ result, onDismiss }) {
  const failed = result.failed || [];
  // Unpublished offerings that Advisor drafts still use (Req 27: drafts do not block unpublishing).
  const notes = (result.unpublished || []).filter((o) => o.note);
  return (
    <Alert variant={failed.length ? 'warning' : 'success'} icon={failed.length ? AlertTriangle : CheckCircle2}>
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="font-semibold">{result.message}</p>
          {notes.length > 0 && (
            <ul className="mt-1 space-y-1">
              {notes.map((o) => (
                <li key={o._id}><span className="font-semibold">{o.courseCode}:</span> {o.note}</li>
              ))}
            </ul>
          )}
          {failed.length > 0 && (
            <ul className="mt-1 space-y-1">
              {failed.map((f) => (
                <li key={f._id}><span className="font-semibold">{f.courseCode}:</span> {f.reasons.join('; ')}</li>
              ))}
            </ul>
          )}
        </div>
        <button type="button" onClick={onDismiss} aria-label="Dismiss" className="rounded p-0.5 opacity-70 hover:opacity-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500">
          <X className="h-4 w-4" />
        </button>
      </div>
    </Alert>
  );
}

export default function CourseOfferingsPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const list = useCourseOfferings();
  const {
    terms, termId, selectedTerm, filters, offerings, loading, hasResult,
  } = list;
  const readOnly = Boolean(selectedTerm?.isEnded);

  const [flash, setFlash] = useState(() => location.state?.flash || null);
  const [bulkResult, setBulkResult] = useState(null);
  const [problem, setProblem] = useState(null);
  const [running, setRunning] = useState(null); // 'publish' | 'unpublish' | 'publishAll'
  const [confirmAll, setConfirmAll] = useState(false);
  const [creating, setCreating] = useState(false);
  const [duplicating, setDuplicating] = useState(false);
  const [selection, setSelection] = useState({ termId: null, ids: new Set() });

  // The flash message (e.g. "CSEN 401 offering was deleted") is shown once, not again on refresh.
  useEffect(() => {
    if (location.state?.flash) navigate(`${location.pathname}${location.search}`, { replace: true, state: null });
  }, [location, navigate]);

  const visibleIds = new Set(offerings.map((o) => o._id));
  const selected = new Set(selection.termId === termId ? [...selection.ids].filter((id) => visibleIds.has(id)) : []);
  const setSelected = (ids) => setSelection({ termId, ids });

  const clearFeedback = () => { setFlash(null); setBulkResult(null); setProblem(null); };

  const runBulk = async (publish, ids) => {
    clearFeedback();
    setRunning(ids ? (publish ? 'publish' : 'unpublish') : 'publishAll');
    try {
      setBulkResult(await courseOfferingApi.setPublishedForTerm(termId, publish, ids));
      setSelected(new Set());
      list.reload();
    } catch (err) {
      setProblem(toProblem(err, `Could not ${publish ? 'publish' : 'unpublish'} the offerings.`));
      list.reload(); // e.g. another admin deleted one of the selected offerings
    } finally {
      setRunning(null);
      setConfirmAll(false);
    }
  };

  const openOffering = (o) => navigate(`/admin/offerings/${o._id}`, { state: { from: location.search } });

  const header = (
    <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
      <div className="min-w-0 max-w-2xl">
        <h1 className="text-3xl font-bold text-gray-900">Course Offerings</h1>
        <p className="mt-2 text-gray-500">Courses delivered in a term, with their lecture, tutorial and lab slots. Only published offerings can be scheduled. An offering cannot be unpublished while a published group schedule or a student schedule sent for review or processed uses it; Advisor drafts do not block it.</p>
      </div>
      {terms.length > 0 && (
        <div className="flex shrink-0 flex-col gap-3 sm:flex-row sm:items-end">
          <label className="block sm:w-72">
            <span className="mb-1 block text-xs font-semibold text-gray-700">Academic term</span>
            <span className="relative block">
              <CalendarRange className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-indigo-600" />
              <select value={termId} onChange={(e) => { clearFeedback(); list.setTerm(e.target.value); }} className={`${inputClass()} pl-9 font-semibold`}>
                {terms.map((t) => <option key={t._id} value={t._id}>{termOptionLabel(t)}</option>)}
              </select>
            </span>
          </label>
          {!readOnly && (
            <div className="flex shrink-0 flex-wrap gap-2 sm:justify-end">
              <Button variant="secondary" icon={Copy} onClick={() => { clearFeedback(); setDuplicating(true); }}>Duplicate offerings</Button>
              <Button icon={Plus} onClick={() => setCreating(true)}>New offering</Button>
            </div>
          )}
        </div>
      )}
    </div>
  );

  if (list.termsLoading) {
    return (
      <div className="space-y-6">
        {header}
        <p className="flex items-center justify-center gap-2 py-16 text-gray-500"><Loader2 className="h-5 w-5 animate-spin" /> Loading academic terms...</p>
      </div>
    );
  }
  if (list.termsError) {
    return (
      <div className="space-y-6">
        {header}
        <Alert icon={AlertCircle}>{list.termsError}</Alert>
        <Button variant="secondary" icon={RotateCw} onClick={list.retryTerms}>Try again</Button>
      </div>
    );
  }
  if (!terms.length) {
    return (
      <div className="space-y-6">
        {header}
        <EmptyState icon={CalendarRange} title="No academic terms yet" description="An academic term has to exist before courses can be offered in it." />
      </div>
    );
  }

  let body;
  if (list.error) {
    body = (
      <div className="space-y-4 p-6">
        <Alert icon={AlertCircle}>{list.error}</Alert>
        <Button variant="secondary" icon={RotateCw} onClick={list.reload}>Try again</Button>
      </div>
    );
  } else if (!hasResult) {
    body = <p className="flex items-center justify-center gap-2 py-16 text-gray-500"><Loader2 className="h-5 w-5 animate-spin" /> Loading course offerings...</p>;
  } else if (!offerings.length) {
    body = list.hasFilters ? (
      <div className="p-6">
        <EmptyState
          icon={FilterX}
          title="No offerings match these filters"
          description="Try a different search or clear the filters."
          action={<Button variant="secondary" icon={FilterX} onClick={list.clearFilters}>Clear filters</Button>}
        />
      </div>
    ) : (
      <div className="p-6">
        <EmptyState
          icon={Layers}
          title={`No course offerings in ${selectedTerm?.name} yet`}
          description={readOnly ? 'This term has ended.' : 'Create the first one, then add its lecture, tutorial and lab slots.'}
          action={!readOnly && <Button icon={Plus} onClick={() => setCreating(true)}>New offering</Button>}
        />
      </div>
    );
  } else {
    body = (
      <div className={`transition-opacity ${loading ? 'pointer-events-none opacity-60' : ''}`} aria-busy={loading}>
        <OfferingsTable
          offerings={offerings}
          selectable={!readOnly}
          selected={selected}
          onToggle={(id) => {
            const next = new Set(selected);
            if (next.has(id)) next.delete(id); else next.add(id);
            setSelected(next);
          }}
          onToggleAll={(all) => setSelected(all ? new Set(offerings.map((o) => o._id)) : new Set())}
          linkTo={(o) => `/admin/offerings/${o._id}`}
          onOpen={openOffering}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {header}

      {readOnly && (
        <Alert variant="warning" icon={Lock}>{selectedTerm.name} has ended, so its course offerings are read-only.</Alert>
      )}
      {flash && <Alert variant="success" icon={CheckCircle2}>{flash}</Alert>}
      {bulkResult && <BulkFeedback result={bulkResult} onDismiss={() => setBulkResult(null)} />}
      <ProblemAlert problem={problem} />

      <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm" aria-label="Course offerings">
        <div className="space-y-4 border-b border-gray-100 p-4 sm:p-5">
          <div className="flex flex-col gap-3 xl:flex-row xl:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
              <input
                type="search"
                value={list.searchText}
                onChange={(e) => list.setSearchText(e.target.value)}
                placeholder="Search by course code or name"
                aria-label="Search course offerings"
                className={`${inputClass()} pl-9`}
              />
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <div className="inline-flex rounded-xl bg-gray-100 p-1" role="group" aria-label="Publication status">
                {STATUS_TABS.map((tab) => (
                  <button
                    key={tab.value}
                    type="button"
                    aria-pressed={filters.status === tab.value}
                    onClick={() => list.setFilter('status', tab.value)}
                    className={`rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                      filters.status === tab.value ? 'bg-white text-indigo-700 shadow-sm' : 'text-gray-600 hover:text-gray-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <div className="w-40">
              <select value={filters.major} onChange={(e) => list.setFilter('major', e.target.value)} aria-label="Filter by major" className={inputClass()}>
                <option value="">All majors</option>
                {ELIGIBLE_MAJORS.filter((m) => m.value !== 'ALL').map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
              </select>
              </div>
              <div className="w-40">
              <select value={filters.semester} onChange={(e) => list.setFilter('semester', e.target.value)} aria-label="Filter by semester" className={inputClass()}>
                <option value="">All semesters</option>
                {SEMESTERS.map((s) => <option key={s} value={s}>Semester {s}</option>)}
              </select>
              </div>
              {/* Always rendered (hidden when unused) so the toolbar does not shift when filters change. */}
              <button
                type="button"
                onClick={list.clearFilters}
                disabled={!list.hasFilters}
                aria-hidden={!list.hasFilters}
                tabIndex={list.hasFilters ? 0 : -1}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-semibold text-gray-500 hover:text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${list.hasFilters ? '' : 'invisible'}`}
              >
                <X className="h-4 w-4" /> Clear
              </button>
            </div>
          </div>

          <div className="flex min-h-[2.75rem] flex-wrap items-center justify-between gap-3">
            {selected.size > 0 ? (
              <div className="flex flex-wrap items-center gap-2 animate-fade-in">
                <span className="mr-1 text-sm font-semibold text-indigo-700">{selected.size} selected</span>
                <button type="button" onClick={() => runBulk(true, [...selected])} disabled={Boolean(running)} className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:bg-indigo-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2">
                  {running === 'publish' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Publish
                </button>
                <button type="button" onClick={() => runBulk(false, [...selected])} disabled={Boolean(running)} className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:text-gray-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500">
                  {running === 'unpublish' ? <Loader2 className="h-4 w-4 animate-spin" /> : <EyeOff className="h-4 w-4" />} Unpublish
                </button>
                <button type="button" onClick={() => setSelected(new Set())} disabled={Boolean(running)} className="rounded-lg px-2 py-2 text-sm font-semibold text-gray-500 hover:text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500">
                  Clear selection
                </button>
              </div>
            ) : (
              <p className="text-sm text-gray-500" aria-live="polite">
                {hasResult ? `${offerings.length} offering${offerings.length === 1 ? '' : 's'} in ${selectedTerm?.name}` : ' '}
                {loading && hasResult && <Loader2 className="ml-2 inline h-4 w-4 animate-spin text-indigo-600" />}
              </p>
            )}
            {!readOnly && !(hasResult && !offerings.length && !list.hasFilters) && (
              <button
                type="button"
                onClick={() => { clearFeedback(); setConfirmAll(true); }}
                disabled={Boolean(running)}
                className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold text-indigo-600 hover:bg-indigo-50 disabled:text-gray-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
              >
                <Send className="h-4 w-4" /> Publish all drafts
              </button>
            )}
          </div>
        </div>
        {body}
      </section>

      <ConfirmDialog
        open={confirmAll}
        title={`Publish every draft in ${selectedTerm?.name}?`}
        confirmLabel="Publish drafts"
        confirmVariant="primary"
        icon={Send}
        loading={running === 'publishAll'}
        onConfirm={() => runBulk(true)}
        onCancel={() => setConfirmAll(false)}
      >
        Published offerings can be used for scheduling. Drafts that are not ready stay drafts, and you will see why.
      </ConfirmDialog>

      {creating && selectedTerm && (
        <CreateOfferingDialog
          term={selectedTerm}
          onClose={() => setCreating(false)}
          onCreated={(offering, message) => navigate(`/admin/offerings/${offering._id}`, {
            state: { flash: message, from: `?term=${termId}` },
          })}
        />
      )}

      {duplicating && selectedTerm && (
        <DuplicateOfferingsDialog
          targetTerm={selectedTerm}
          terms={terms}
          onClose={() => setDuplicating(false)}
          onCompleted={(result) => { setBulkResult(result); list.reload(); }}
        />
      )}

    </div>
  );
}
