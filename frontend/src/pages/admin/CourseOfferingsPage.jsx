// Req 23: Administrator views the course offerings of an academic term and opens one.
// Req 22: "New offering" opens the step-by-step setup page. Req 24: copy offerings from an earlier term.
// Req 27: publish / unpublish the selected offerings, or every draft of the term.
import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowRight, ChevronRight, Copy, Plus, Search,
} from 'lucide-react';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import { ProblemText } from '../../components/ui/ProblemAlert';
import FilterBar from '../../components/ui/FilterBar';
import TransientStatus from '../../components/ui/TransientStatus';
import { SelectField, TextField } from '../../components/ui/FormFields';
import { StatusFilter } from '../../components/requests/RequestList';
import OfferingsTable from '../../components/offerings/OfferingsTable';
import DuplicateOfferingsDialog from '../../components/offerings/DuplicateOfferingsDialog';
import useCourseOfferings from '../../hooks/useCourseOfferings';
import { courseOfferingApi } from '../../api/courseOfferingApi';
import { toProblem } from '../../utils/errorMessage';
import { ELIGIBLE_MAJORS, SEMESTERS } from '../../constants/courseOfferings';
import { primaryButtonClass, secondaryButtonClass, textLinkClass } from '../../components/ui/oxford';

const MAJOR_OPTIONS = ELIGIBLE_MAJORS.filter((m) => m.value !== 'ALL');
const SEMESTER_OPTIONS = SEMESTERS.map((s) => ({ value: String(s), label: `Semester ${s}` }));
const termLabel = (t) => `${t.name}${t.isCurrent ? ' (current)' : ''}${t.isEnded ? ' (ended)' : ''}`;

// What a bulk action or a copy did, as text next to the list: what happened, then any offering it skipped and why.
function Feedback({ feedback, onDismiss }) {
  const failed = feedback.failed || [];
  const items = [
    ...(feedback.unpublished || []).filter((o) => o.note).map((o) => ({ id: o._id, code: o.courseCode, text: o.note })),
    ...failed.map((f) => ({ id: f._id, code: f.courseCode, text: f.reasons.join('; ') })),
  ];
  if (!items.length) return <TransientStatus message={feedback.message} onDismiss={onDismiss} />;

  return (
    <div role="status" className="max-w-3xl space-y-1">
      <p className="text-ink">{feedback.message}</p>
      <ul className="divide-y divide-rule border-y border-rule text-[15px]">
        {items.map((i) => <li key={i.id} className="py-2"><span className="font-semibold text-ink">{i.code}</span> <span className="text-ink">{i.text}</span></li>)}
      </ul>
    </div>
  );
}

// A term with no offerings yet: the two ways to start, as a short list of actions.
function StartTerm({ term, newTo, onCopy }) {
  const row = 'group flex w-full items-center gap-4 py-4 text-left transition-colors hover:bg-white focus:outline-none focus-visible:bg-white';
  return (
    <section aria-labelledby="start-heading" className="max-w-2xl space-y-3">
      <h2 id="start-heading" className="font-serif text-2xl font-semibold text-ink">No courses offered in {term.name} yet</h2>
      <ul className="divide-y divide-rule border-y border-rule">
        <li>
          <button type="button" onClick={onCopy} className={row}>
            <Copy aria-hidden="true" className="h-5 w-5 shrink-0 text-indigo-600" />
            <span className="flex-1">
              <span className="block font-semibold text-ink group-hover:text-indigo-700">Copy from a past term</span>
              <span className="block text-sm text-muted">Courses, staff, groups and classes come across as drafts.</span>
            </span>
            <ChevronRight aria-hidden="true" className="h-4 w-4 text-muted" />
          </button>
        </li>
        <li>
          <Link to={newTo} className={row}>
            <Plus aria-hidden="true" className="h-5 w-5 shrink-0 text-indigo-600" />
            <span className="flex-1">
              <span className="block font-semibold text-ink group-hover:text-indigo-700">Offer one course</span>
              <span className="block text-sm text-muted">Set it up step by step from the catalogue.</span>
            </span>
            <ChevronRight aria-hidden="true" className="h-4 w-4 text-muted" />
          </Link>
        </li>
      </ul>
    </section>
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
  const [copying, setCopying] = useState(false);
  const [selection, setSelection] = useState({ termId: null, ids: new Set() });

  // A message from the previous page (e.g. "CSEN 401 offering was deleted") is shown once.
  useEffect(() => {
    if (location.state?.flash) navigate(`${location.pathname}${location.search}`, { replace: true, state: null });
  }, [location, navigate]);

  const visible = new Set(offerings.map((o) => o._id));
  const selected = new Set(selection.termId === termId ? [...selection.ids].filter((id) => visible.has(id)) : []);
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
      list.reload();
    } finally {
      setRunning(null);
      setConfirmAll(false);
    }
  };

  const newTo = `/admin/offerings/new${termId ? `?term=${termId}` : ''}`;
  const termEmpty = hasResult && counts.all === 0 && !list.hasFilters;

  const header = (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <h1 className="font-serif text-4xl font-semibold leading-tight text-ink">Course offerings</h1>
      {terms.length > 0 && !readOnly && !termEmpty && (
        <div className="flex flex-wrap gap-3">
          <button type="button" onClick={() => { clearFeedback(); setCopying(true); }} className={secondaryButtonClass}>
            <Copy aria-hidden="true" className="h-4 w-4" />Copy from a past term
          </button>
          <Link to={newTo} className={primaryButtonClass}><Plus aria-hidden="true" className="h-4 w-4" />New offering</Link>
        </div>
      )}
    </div>
  );

  if (list.termsLoading) return <div className="space-y-6">{header}<p role="status" className="text-muted">Loading academic terms…</p></div>;
  if (list.termsError) {
    return (
      <div className="space-y-6">
        {header}
        <p role="alert" className="flex flex-wrap items-center gap-x-3 text-maroon">
          {list.termsError}
          <button type="button" onClick={list.retryTerms} className={textLinkClass}>Try again</button>
        </p>
      </div>
    );
  }
  if (!terms.length) {
    return <div className="space-y-6">{header}<p className="text-muted">Create an academic term first; courses are offered per term.</p></div>;
  }

  let body;
  if (list.error) {
    body = (
      <p role="alert" className="flex flex-wrap items-center gap-x-3 border-y border-rule py-4 text-maroon">
        {list.error}
        <button type="button" onClick={list.reload} className={textLinkClass}>Try again</button>
      </p>
    );
  } else if (!hasResult) {
    body = <p role="status" className="border-t-2 border-indigo-600 py-6 text-muted">Loading course offerings…</p>;
  } else if (termEmpty) {
    body = readOnly
      ? <p className="text-muted">No courses were offered in {selectedTerm.name}.</p>
      : <StartTerm term={selectedTerm} newTo={newTo} onCopy={() => { clearFeedback(); setCopying(true); }} />;
  } else if (!offerings.length) {
    body = (
      <p className="flex flex-wrap items-center gap-x-3 border-y border-rule py-4 text-muted">
        No offerings match these filters.
        <button type="button" onClick={list.clearFilters} className={textLinkClass}>Clear filters</button>
      </p>
    );
  } else {
    body = (
      <div aria-busy={loading} className={`transition-opacity ${loading ? 'opacity-60' : ''}`}>
        <OfferingsTable
          offerings={offerings}
          pageIndex={list.pageIndex}
          onPageChange={list.setPageIndex}
          selectable={!readOnly}
          selected={selected}
          onToggle={(id) => {
            const next = new Set(selected);
            if (next.has(id)) next.delete(id); else next.add(id);
            setSelected(next);
          }}
          onToggleAll={(ids, on) => {
            const next = new Set(selected);
            ids.forEach((id) => (on ? next.add(id) : next.delete(id)));
            setSelected(next);
          }}
          linkState={{ from: location.search }}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {header}

      <FilterBar
        label="Offering filters"
        search={<TextField appearance="filter" label="Search" icon={Search} type="search" value={list.searchText} onChange={list.setSearchText} placeholder="Code or name, e.g. CSEN 301" />}
        onClear={list.hasFilters ? list.clearFilters : undefined}
      >
        <SelectField appearance="filter" label="Term" value={termId} onChange={(v) => { clearFeedback(); list.setTerm(v); }} options={terms.map((t) => ({ value: t._id, label: termLabel(t) }))} />
        <SelectField appearance="filter" label="Major" value={filters.major} onChange={(v) => list.setFilter('major', v)} options={MAJOR_OPTIONS} placeholder="Any major" />
        <SelectField appearance="filter" label="Semester" value={filters.semester} onChange={(v) => list.setFilter('semester', v)} options={SEMESTER_OPTIONS} placeholder="Any semester" />
      </FilterBar>

      {readOnly && <p className="text-muted">{selectedTerm.name} has ended, so its offerings are read-only.</p>}
      {feedback && <Feedback feedback={feedback} onDismiss={setFeedback} />}
      {problem && <div role="alert" className="max-w-prose text-maroon"><ProblemText problem={problem} /></div>}

      {!termEmpty && (
        <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-6 gap-y-3">
          {selected.size > 0 ? (
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <span className="text-sm font-semibold text-ink">{selected.size} selected</span>
              <button type="button" onClick={() => runBulk(true, [...selected])} disabled={Boolean(running)} className={primaryButtonClass}>{running === 'publish' ? 'Publishing…' : 'Publish'}</button>
              <button type="button" onClick={() => runBulk(false, [...selected])} disabled={Boolean(running)} className={secondaryButtonClass}>{running === 'unpublish' ? 'Unpublishing…' : 'Unpublish'}</button>
              <button type="button" onClick={() => setSelected(new Set())} disabled={Boolean(running)} className={textLinkClass}>Clear selection</button>
            </div>
          ) : (
            <StatusFilter
              label="Publication status"
              value={filters.status}
              onChange={(v) => list.setFilter('status', v)}
              options={[
                { value: '', label: hasResult ? `All (${counts.all})` : 'All' },
                { value: 'draft', label: hasResult ? `Drafts (${counts.draft})` : 'Drafts' },
                { value: 'published', label: hasResult ? `Published (${counts.published})` : 'Published' },
              ]}
            />
          )}
          {!readOnly && hasResult && counts.draft > 0 && selected.size === 0 && (
            <button type="button" onClick={() => { clearFeedback(); setConfirmAll(true); }} disabled={Boolean(running)} className={textLinkClass}>
              Publish all ready drafts<ArrowRight aria-hidden="true" className="h-4 w-4" />
            </button>
          )}
        </div>
      )}

      {body}

      <ConfirmDialog
        open={confirmAll}
        title={`Publish the drafts of ${selectedTerm?.name}?`}
        confirmLabel="Publish drafts"
        confirmVariant="primary"
        loading={running === 'publishAll'}
        onConfirm={() => runBulk(true)}
        onCancel={() => setConfirmAll(false)}
      >
        Drafts that aren&apos;t ready stay drafts, and you&apos;ll see why.
      </ConfirmDialog>

      {copying && selectedTerm && (
        <DuplicateOfferingsDialog
          targetTerm={selectedTerm}
          terms={terms}
          onClose={() => setCopying(false)}
          onCompleted={(result) => {
            setCopying(false);
            setFeedback({ message: result.message });
            list.reload();
          }}
        />
      )}
    </div>
  );
}
