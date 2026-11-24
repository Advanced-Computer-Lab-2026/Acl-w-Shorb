// Req 23: Administrator views the course offerings of an academic term and opens one for its details.
// Req 22: creates an offering. Req 24: copies offerings from an earlier term. Req 27: publishes / unpublishes.
import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Plus, Search, Loader2, RotateCw, Send, EyeOff, X, CheckCircle2, AlertTriangle, AlertCircle, Copy, FilterX, Lock,
} from 'lucide-react';
import Button from '../../components/ui/Button';
import Alert from '../../components/ui/Alert';
import ProblemAlert from '../../components/ui/ProblemAlert';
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
  { value: '', label: 'All', count: 'all' },
  { value: 'draft', label: 'Drafts', count: 'draft' },
  { value: 'published', label: 'Published', count: 'published' },
];

const termOptionLabel = (t) => `${t.name}${t.isCurrent ? ' (current)' : ''}${t.isEnded ? ' (ended)' : ''}`;

function Feedback({ feedback, onDismiss }) {
  const failed = feedback.failed || [];
  // Unpublished offerings that Advisor drafts still use (Req 27: drafts do not block unpublishing).
  const items = [
    ...(feedback.unpublished || []).filter((o) => o.note).map((o) => ({ id: o._id, code: o.courseCode, text: o.note })),
    ...failed.map((f) => ({ id: f._id, code: f.courseCode, text: f.reasons.join('; ') })),
  ];
  return (
    <Alert variant={failed.length ? 'warning' : 'success'} icon={failed.length ? AlertTriangle : CheckCircle2}>
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="font-semibold">{feedback.message}</p>
          {items.length > 0 && (
            <ul className="mt-1 space-y-0.5">
              {items.map((i) => <li key={i.id}><span className="font-semibold">{i.code}:</span> {i.text}</li>)}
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

function Loading({ children }) {
  return <p role="status" className="flex items-center justify-center gap-2 py-16 text-sm text-gray-500"><Loader2 className="h-5 w-5 animate-spin text-indigo-600" /> {children}</p>;
}

// A new term: copying last year's structure is usually the fastest start, so it is offered first.
function EmptyTerm({ term, readOnly, onCopy, onCreate }) {
  if (readOnly) return <p className="px-6 py-16 text-center text-gray-500">No courses were offered in {term.name}.</p>;
  return (
    <div className="px-6 py-14 text-center">
      <h2 className="text-lg font-bold text-gray-950">No courses offered in {term.name} yet</h2>
      <div className="mx-auto mt-6 grid max-w-xl gap-px overflow-hidden rounded-xl border border-gray-200 bg-gray-200 text-left sm:grid-cols-2">
        <button type="button" onClick={onCopy} className="group flex items-start gap-3 bg-white p-5 text-left transition-colors hover:bg-indigo-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-500">
          <Copy className="mt-0.5 h-5 w-5 shrink-0 text-indigo-600" aria-hidden="true" />
          <span>
            <span className="block font-semibold text-gray-950">Copy from a past term</span>
            <span className="mt-0.5 block text-sm text-gray-500">Courses, staff and slots, as drafts</span>
          </span>
        </button>
        <button type="button" onClick={onCreate} className="group flex items-start gap-3 bg-white p-5 text-left transition-colors hover:bg-indigo-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-500">
          <Plus className="mt-0.5 h-5 w-5 shrink-0 text-indigo-600" aria-hidden="true" />
          <span>
            <span className="block font-semibold text-gray-950">Offer a course</span>
            <span className="mt-0.5 block text-sm text-gray-500">Start one from the catalogue</span>
          </span>
        </button>
      </div>
    </div>
  );
}

export default function CourseOfferingsPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const list = useCourseOfferings();
  const {
    terms, termId, selectedTerm, filters, offerings, counts, loading, hasResult,
  } = list;
  const readOnly = Boolean(selectedTerm?.isEnded);

  const [feedback, setFeedback] = useState(() => (location.state?.flash ? { message: location.state.flash } : null));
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
  const clearFeedback = () => { setFeedback(null); setProblem(null); };

  const runBulk = async (publish, ids) => {
    clearFeedback();
    setRunning(ids ? (publish ? 'publish' : 'unpublish') : 'publishAll');
    try {
      setFeedback(await courseOfferingApi.setPublishedForTerm(termId, publish, ids));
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
  const startCopy = () => { clearFeedback(); setDuplicating(true); };
  const startCreate = () => { clearFeedback(); setCreating(true); };
  const termEmpty = hasResult && counts.all === 0 && !list.hasFilters;

  const header = (
    <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-3xl font-bold tracking-tight text-gray-950">Course offerings</h1>
        {terms.length > 0 && (
          <label className="mt-2 inline-flex items-center gap-2 text-sm text-gray-500">
            <span className="sr-only">Academic term</span>
            <select
              value={termId}
              onChange={(e) => { clearFeedback(); list.setTerm(e.target.value); }}
              className="-ml-1 cursor-pointer rounded-lg border-0 bg-transparent py-1 pl-1 pr-8 text-base font-semibold text-indigo-700 hover:bg-indigo-50 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              {terms.map((t) => <option key={t._id} value={t._id}>{termOptionLabel(t)}</option>)}
            </select>
            {readOnly && <span className="inline-flex items-center gap-1 text-gray-500"><Lock className="h-3.5 w-3.5" aria-hidden="true" /> Ended, read-only</span>}
          </label>
        )}
      </div>
      {terms.length > 0 && !readOnly && !termEmpty && (
        <div className="flex shrink-0 flex-wrap gap-3">
          <Button variant="secondary" icon={Copy} onClick={startCopy}>Copy from past term</Button>
          <Button icon={Plus} onClick={startCreate}>New offering</Button>
        </div>
      )}
    </header>
  );

  if (list.termsLoading) return <div className="space-y-6">{header}<Loading>Loading academic terms…</Loading></div>;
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
    return <div className="space-y-6">{header}<p className="text-gray-500">Create an academic term first; courses are offered per term.</p></div>;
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
    body = <Loading>Loading course offerings…</Loading>;
  } else if (termEmpty) {
    body = <EmptyTerm term={selectedTerm} readOnly={readOnly} onCopy={startCopy} onCreate={startCreate} />;
  } else if (!offerings.length) {
    body = (
      <div className="px-6 py-14 text-center">
        <p className="font-semibold text-gray-950">No offerings match</p>
        <button type="button" onClick={list.clearFilters} className="mt-3 inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-sm font-semibold text-indigo-700 hover:bg-indigo-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500">
          <FilterX className="h-4 w-4" /> Clear filters
        </button>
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

      {feedback && <Feedback feedback={feedback} onDismiss={() => setFeedback(null)} />}
      <ProblemAlert problem={problem} />

      <section className="overflow-hidden rounded-xl border border-gray-200 bg-white" aria-label="Course offerings">
        {!termEmpty && (
          <div className="space-y-3 border-b border-gray-200 p-4">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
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
              <div className="flex flex-wrap items-center gap-2">
                <select value={filters.major} onChange={(e) => list.setFilter('major', e.target.value)} aria-label="Filter by major" className={`${inputClass()} !w-36`}>
                  <option value="">All majors</option>
                  {ELIGIBLE_MAJORS.filter((m) => m.value !== 'ALL').map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                </select>
                <select value={filters.semester} onChange={(e) => list.setFilter('semester', e.target.value)} aria-label="Filter by semester" className={`${inputClass()} !w-36`}>
                  <option value="">All semesters</option>
                  {SEMESTERS.map((s) => <option key={s} value={s}>Semester {s}</option>)}
                </select>
              </div>
            </div>

            {/* Fixed height so switching between the tabs and the selection bar does not move the table. */}
            <div className="flex min-h-[2.5rem] flex-wrap items-center justify-between gap-3">
              {selected.size > 0 ? (
                <div className="flex flex-wrap items-center gap-2 animate-fade-in">
                  <span className="mr-1 text-sm font-semibold text-indigo-700">{selected.size} selected</span>
                  <Button size="sm" icon={Send} onClick={() => runBulk(true, [...selected])} loading={running === 'publish'} disabled={Boolean(running)}>Publish</Button>
                  <Button size="sm" variant="secondary" icon={EyeOff} onClick={() => runBulk(false, [...selected])} loading={running === 'unpublish'} disabled={Boolean(running)}>Unpublish</Button>
                  <button type="button" onClick={() => setSelected(new Set())} disabled={Boolean(running)} className="rounded-lg px-2 py-1.5 text-sm font-semibold text-gray-500 hover:text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500">
                    Cancel
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-1" role="group" aria-label="Publication status">
                  {STATUS_TABS.map((tab) => {
                    const active = filters.status === tab.value;
                    return (
                      <button
                        key={tab.value}
                        type="button"
                        aria-pressed={active}
                        onClick={() => list.setFilter('status', tab.value)}
                        className={`rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                          active ? 'bg-indigo-50 text-indigo-700' : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'
                        }`}
                      >
                        {tab.label}
                        {hasResult && <span className={`ml-1.5 tabular-nums ${active ? 'text-indigo-500' : 'text-gray-400'}`}>{counts[tab.count]}</span>}
                      </button>
                    );
                  })}
                  {loading && hasResult && <Loader2 className="ml-2 h-4 w-4 animate-spin text-indigo-600" aria-label="Updating" />}
                  {list.hasFilters && (
                    <button type="button" onClick={list.clearFilters} className="ml-2 inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-sm font-semibold text-gray-500 hover:text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500">
                      <X className="h-4 w-4" /> Clear filters
                    </button>
                  )}
                </div>
              )}
              {!readOnly && hasResult && counts.draft > 0 && selected.size === 0 && (
                <Button size="sm" variant="secondary" icon={Send} onClick={() => { clearFeedback(); setConfirmAll(true); }} disabled={Boolean(running)}>
                  Publish all drafts
                </Button>
              )}
            </div>
          </div>
        )}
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
        Drafts that aren&apos;t ready stay drafts, and you&apos;ll see why.
      </ConfirmDialog>

      {creating && selectedTerm && (
        <CreateOfferingDialog
          term={selectedTerm}
          onClose={() => setCreating(false)}
          onCreated={(offering) => navigate(`/admin/offerings/${offering._id}`, {
            state: { created: true, from: `?term=${termId}` },
          })}
        />
      )}

      {duplicating && selectedTerm && (
        <DuplicateOfferingsDialog
          targetTerm={selectedTerm}
          terms={terms}
          onClose={() => setDuplicating(false)}
          onCompleted={(result) => {
            setDuplicating(false);
            setFeedback({ message: result.message });
            list.reload();
          }}
        />
      )}
    </div>
  );
}
