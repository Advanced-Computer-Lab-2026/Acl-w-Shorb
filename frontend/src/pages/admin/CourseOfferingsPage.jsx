import TableLoading from '../../components/ui/TableLoading';
// Req 23: Administrator views the course offerings of an academic term and opens one.
// Req 22: "New offering" opens the step-by-step setup page. Req 24: copy offerings from an earlier term.
// Req 27: publish / unpublish the selected offerings, or every draft (or every published offering) of the term.
// With the Drafts / Published filter on, only the action that fits that status is offered.
import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertTriangle, ArrowRight, ChevronRight, Copy, Info, Plus, Search,
} from 'lucide-react';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import Dialog from '../../components/ui/Dialog';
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

// What a bulk action did when something needs reading: the offerings it couldn't publish / unpublish and why,
// notes on the ones it did (Advisor drafts still using them), or the error that stopped it. Shown as a pop-up.
function BulkResultDialog({ result, onClose }) {
  const { feedback, problem, publish } = result;
  const failed = feedback?.failed || [];
  const notes = (feedback?.unpublished || []).filter((o) => o.note);
  const verb = publish ? 'published' : 'unpublished';
  const done = feedback ? (feedback[verb] || []).length : 0;
  let title = 'Check these offerings';
  if (problem) title = `Could not ${publish ? 'publish' : 'unpublish'} the offerings`;
  else if (failed.length) title = `${failed.length} offering${failed.length === 1 ? '' : 's'} could not be ${verb}`;

  return (
    <Dialog
      open
      size="md"
      appearance="record"
      onClose={onClose}
      title={title}
      description={done ? `${done} offering${done === 1 ? ' was' : 's were'} ${verb}.` : undefined}
      footer={<button type="button" onClick={onClose} className={primaryButtonClass}>OK</button>}
    >
      {problem ? (
        <div role="alert" className="rounded-sm bg-red-50 px-3 py-2 text-sm text-maroon"><ProblemText problem={problem} /></div>
      ) : (
        <ul className="divide-y divide-gray-100 rounded-sm border border-gray-200 text-sm">
          {failed.map((f) => (
            <li key={f._id} className="flex gap-3 px-4 py-2.5">
              <AlertTriangle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-maroon" />
              <span className="min-w-0">
                <span className="font-semibold text-ink">{f.courseCode}</span>
                <ul className="mt-0.5 space-y-0.5 text-muted">{f.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
              </span>
            </li>
          ))}
          {notes.map((o) => (
            <li key={o._id} className="flex gap-3 px-4 py-2.5">
              <Info aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
              <span className="min-w-0">
                <span className="font-semibold text-ink">{o.courseCode}</span>
                <span className="mt-0.5 block text-muted">{o.note}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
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
  const [running, setRunning] = useState(null); // 'publish' | 'unpublish' | 'publishAll' | 'unpublishAll'
  const [confirmAll, setConfirmAll] = useState(null); // 'publish' | 'unpublish' while asking
  const [bulkResult, setBulkResult] = useState(null); // { publish, feedback?, problem? } shown as a pop-up
  const [copying, setCopying] = useState(false);
  const [selection, setSelection] = useState({ termId: null, ids: new Set() });

  // A message from the previous page (e.g. "CSEN 401 was deleted with its 6 classes") is shown once.
  useEffect(() => {
    if (location.state?.flash) navigate(`${location.pathname}${location.search}`, { replace: true, state: null });
  }, [location, navigate]);

  const visible = new Set(offerings.map((o) => o._id));
  const selected = new Set(selection.termId === termId ? [...selection.ids].filter((id) => visible.has(id)) : []);
  const setSelected = (ids) => setSelection({ termId, ids });
  const clearFeedback = () => setFeedback(null);

  // Everything went through: a short status line. Anything refused, noted or failed: a pop-up.
  const runBulk = async (publish, ids) => {
    clearFeedback();
    const action = publish ? 'publish' : 'unpublish';
    setRunning(ids ? action : `${action}All`);
    try {
      const result = await courseOfferingApi.setPublishedForTerm(termId, publish, ids);
      const needsReading = result.failed?.length > 0 || (result.unpublished || []).some((o) => o.note);
      if (needsReading) setBulkResult({ publish, feedback: result });
      else setFeedback({ message: result.message });
      setSelected(new Set());
      list.reload();
    } catch (err) {
      setBulkResult({ publish, problem: toProblem(err, `Could not ${action} the offerings.`) });
      list.reload();
    } finally {
      setRunning(null);
      setConfirmAll(null);
    }
  };

  // Drafts filter: only publishing applies; Published filter: only unpublishing.
  const canPublish = filters.status !== 'published';
  const canUnpublish = filters.status !== 'draft';
  let allAction = null;
  if (filters.status === 'published') allAction = counts.published > 0 ? 'unpublish' : null;
  else allAction = counts.draft > 0 ? 'publish' : null;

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

  if (list.termsLoading) return <div className="space-y-6">{header}<TableLoading initialHeight={440} label="Loading course offerings" /></div>;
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
    body = null;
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
      {feedback && <TransientStatus message={feedback.message} onDismiss={setFeedback} />}

      {!termEmpty && (
        <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-6 gap-y-3">
          {selected.size > 0 ? (
            // The count and "Clear selection" live at the top of the table card.
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              {canPublish && <button type="button" onClick={() => runBulk(true, [...selected])} disabled={Boolean(running)} className={primaryButtonClass}>{running === 'publish' ? 'Publishing…' : `Publish ${selected.size}`}</button>}
              {canUnpublish && <button type="button" onClick={() => runBulk(false, [...selected])} disabled={Boolean(running)} className={canPublish ? secondaryButtonClass : primaryButtonClass}>{running === 'unpublish' ? 'Unpublishing…' : `Unpublish ${selected.size}`}</button>}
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
          {!readOnly && hasResult && allAction && selected.size === 0 && (
            <button type="button" onClick={() => { clearFeedback(); setConfirmAll(allAction); }} disabled={Boolean(running)} className={textLinkClass}>
              {allAction === 'publish' ? 'Publish all ready drafts' : `Unpublish all ${counts.published}`}<ArrowRight aria-hidden="true" className="h-4 w-4" />
            </button>
          )}
        </div>
      )}

      <TableLoading loading={!hasResult && !list.error} initialHeight={440}>{body}</TableLoading>

      <ConfirmDialog
        open={Boolean(confirmAll)}
        title={confirmAll === 'unpublish' ? `Unpublish every offering of ${selectedTerm?.name}?` : `Publish the drafts of ${selectedTerm?.name}?`}
        confirmLabel={confirmAll === 'unpublish' ? 'Unpublish all' : 'Publish drafts'}
        confirmVariant={confirmAll === 'unpublish' ? 'danger' : 'primary'}
        loading={running === 'publishAll' || running === 'unpublishAll'}
        onConfirm={() => runBulk(confirmAll === 'publish')}
        onCancel={() => setConfirmAll(null)}
      >
        {confirmAll === 'unpublish'
          ? 'Every published offering of the term goes back to draft. Ones that can’t be unpublished stay published, and you’ll see why.'
          : 'Drafts that aren’t ready stay drafts, and you’ll see why.'}
      </ConfirmDialog>

      {bulkResult && <BulkResultDialog result={bulkResult} onClose={() => setBulkResult(null)} />}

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
