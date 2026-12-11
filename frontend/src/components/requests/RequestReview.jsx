// The page for one request, the same for every request type the Coordinator decides on: a record sheet.
//   header       back link, what is asked (title), who for and its status (one line)
//   RecordSheet  one white sheet; each RecordRow has a small label on the left (Request, Explanation, Slots,
//                Courses, Effect, Decision) and its content on the right, with thin rules between rows.
//                The Decision row is always last, so the sheet reads in the order a decision is made.
//   History      collapsed, under the sheet
import { createContext, useContext } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, X } from 'lucide-react';
import { StatusText } from './RequestList';
import { controlClass, primaryButtonClass, secondaryButtonClass, textLinkClass } from '../ui/oxford';
import { COORDINATOR_REQUEST_TYPES, requestsPath } from '../../constants/coordinatorRequests';
import { useCameFrom } from '../../hooks/useBackLink';
import useNextPending from '../../hooks/useNextPending';

export function ReviewBody({ children }) {
  return <div className="min-w-0 space-y-6">{children}</div>;
}

// meta: short parts of the line under the title, e.g. ['Omar Zaki', '57-2468'].
// actions: buttons for the whole page (e.g. Edit), on the title's row beside the status.
// backState: router state for the back link (e.g. the list's filters and page).
export function ReviewHeader({ backTo, backLabel = 'Back to requests', backState, title, meta = [], status, actions }) {
  return (
    <header className="space-y-4">
      {/* backTo={null}: no back link (the sidebar link to the list is the way back). */}
      {backTo !== null && <Link to={backTo} state={backState} className={textLinkClass}><ArrowLeft aria-hidden="true" className="h-4 w-4" />{backLabel}</Link>}
      {title && (
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
          <div className="min-w-0">
            <h1 className="break-words font-serif text-4xl font-semibold leading-tight text-ink">{title}</h1>
            <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-muted">
              {meta.filter(Boolean).map((part, index) => (
                <span key={index} className="tabular-nums">{index > 0 && <span aria-hidden="true" className="mr-3">·</span>}{part}</span>
              ))}
            </p>
          </div>
          {(status || actions) && (
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pb-0.5">
              {status && <p className="font-semibold"><span className="sr-only">Status: </span><StatusText status={status.value} label={status.label} /></p>}
              {actions}
            </div>
          )}
        </div>
      )}
    </header>
  );
}

// alignTop: every row's label sits at the top of the row (request pages, whose rows hold tables and long text).
const RecordAlignContext = createContext(false);

export function RecordSheet({ alignTop = false, children }) {
  return (
    <RecordAlignContext.Provider value={alignTop}>
      <div className="divide-y divide-rule border border-rule bg-white">{children}</div>
    </RecordAlignContext.Provider>
  );
}

// One row of the sheet: the label column names the part, the content sits to its right (stacked on phones).
// alignTop (or a RecordSheet with alignTop): the label sits at the top, level with the row's first line, instead of
// floating in the middle of a tall row (a table or a timetable).
export function RecordRow({ label, alignTop, children }) {
  const sheetAlignTop = useContext(RecordAlignContext);
  const top = alignTop ?? sheetAlignTop;
  return (
    <section aria-label={label} className={`grid gap-x-8 gap-y-3 px-5 py-5 sm:px-6 md:grid-cols-[9rem_minmax(0,1fr)] ${top ? 'md:items-start md:[&>h2]:pt-1' : 'md:items-center'}`}>
      <h2 className="text-[13px] font-semibold uppercase tracking-[0.08em] text-muted">{label}</h2>
      <div className="min-w-0 space-y-4">{children}</div>
    </section>
  );
}

// A row of the sheet without the label column, for content that names itself (a table with its own headings):
// it takes the sheet's full width. label is kept for screen readers.
export function RecordWideRow({ label, children }) {
  return (
    <section aria-label={label} className="space-y-4 px-5 py-5 sm:px-6">
      {children}
    </section>
  );
}

// Label-value pairs, aligned in two columns.
export function Facts({ children }) {
  // One fixed label width, so the values line up from row to row of the sheet.
  return <dl className="grid grid-cols-[8rem_minmax(0,1fr)] gap-x-6 gap-y-2.5 sm:grid-cols-[10rem_minmax(0,1fr)]">{children}</dl>;
}

export function Fact({ label, children }) {
  return (
    <div className="contents">
      <dt className="text-muted">{label}</dt>
      <dd className="min-w-0 break-words text-ink">{children}</dd>
    </div>
  );
}

// Someone's own words (the advisor's explanation, the student's note); the row label says whose.
export function Quote({ children }) {
  return <p className="max-w-prose whitespace-pre-wrap break-words text-ink">{children}</p>;
}

// Links to the student's record, so the facts can be checked without losing the request.
export function StudentLinks({ studentId, links = ['profile', 'schedule', 'academic-history'] }) {
  const labels = { profile: 'Advising profile', schedule: 'Schedule', 'academic-history': 'Academic history', '': 'Student overview' };
  const cameFrom = useCameFrom('Back to the request');
  return (
    <p className="flex flex-wrap gap-x-6">
      {links.map((link) => <Link key={link} to={`/students/${studentId}${link ? `/${link}` : ''}`} state={cameFrom} className={textLinkClass}>{labels[link]}</Link>)}
    </p>
  );
}

// The note for a decision, inside the sheet's Decision row. Whether it is required comes from each type's requirement.
// The label says it up front ("Response note (optional)"); under the box only an error or, near the limit, the count.
// inNoteRow: the sheet row itself is labelled "Response note", so the visible label is just "Optional" / "Required".
export function DecisionForm({ note, onNote, noteError, noteRequired, noteMax = 2000, busy, inNoteRow = false }) {
  const nearLimit = note.length > noteMax - 200;
  const message = noteError || (nearLimit ? `${note.length}/${noteMax}` : '');
  const need = noteRequired ? 'required' : 'optional';
  return (
    <div className="max-w-3xl">
      <label htmlFor="decision-note" className="mb-1.5 block text-sm font-semibold text-ink">
        {inNoteRow
          ? <><span className="sr-only">Response note, </span><span className="font-normal text-muted">{need[0].toUpperCase() + need.slice(1)}</span></>
          : <>Response note <span className="font-normal text-muted">({need})</span></>}
      </label>
      <textarea
        id="decision-note"
        rows={3}
        maxLength={noteMax}
        value={note}
        disabled={busy}
        onChange={(event) => onNote(event.target.value)}
        aria-invalid={Boolean(noteError)}
        aria-describedby={message ? 'decision-note-hint' : undefined}
        className={`${controlClass(Boolean(noteError))} resize-y py-2.5 leading-6`}
      />
      {message && <p id="decision-note-hint" className={`mt-1 text-sm ${noteError ? 'font-semibold text-maroon' : 'text-muted'}`}>{message}</p>}
    </div>
  );
}

// Reject / Approve, under the sheet on the page background (see ReviewFooter).
export function DecisionActions({
  rejectLabel = 'Reject', approveLabel = 'Approve', onReject, onApprove, busy, approveDisabled, rejectDisabled,
}) {
  return (
    <div className="flex flex-wrap justify-end gap-3">
      <button type="button" onClick={onReject} disabled={busy || rejectDisabled} className={secondaryButtonClass}><X aria-hidden="true" className="h-4 w-4" />{rejectLabel}</button>
      <button type="button" onClick={onApprove} disabled={busy || approveDisabled} className={primaryButtonClass}><Check aria-hidden="true" className="h-4 w-4" />{approveLabel}</button>
    </div>
  );
}

// The line under the sheet: History on the left, the decision buttons (while pending) on the right.
export function ReviewFooter({ history, actions }) {
  return (
    // The decision buttons on their own row (right), then the History card at full width.
    <div className="space-y-6">
      {actions && <div className="flex justify-end">{actions}</div>}
      {history}
    </div>
  );
}

// The decision once it is made (by anyone): what happened, their note, who and when.
export function DecisionRecord({ outcome, by, at, note }) {
  return (
    <div className="max-w-prose space-y-2">
      <p className="font-semibold text-ink">{outcome}</p>
      {note && <p className="whitespace-pre-wrap break-words text-ink">{note}</p>}
      {(by || at) && <p className="text-sm text-muted">{[by, at].filter(Boolean).join(' · ')}</p>}
    </div>
  );
}

// Shown right after this Coordinator's decision is saved: what happened and where to go next.
export function DecisionSaved({ message, type, currentId, listPath }) {
  const next = useNextPending(type, currentId, true);
  const label = COORDINATOR_REQUEST_TYPES.find((item) => item.key === type)?.label.toLowerCase() || 'requests';
  return (
    <div role="status" className="space-y-1">
      <p className="font-semibold text-emerald-800">{message || 'Decision saved.'}</p>
      <p className="flex flex-wrap items-center gap-x-6 text-ink">
        {next.loading ? <span className="text-muted">Looking for the next request…</span>
          : next.path ? <Link to={next.path} className={textLinkClass}>Next pending request<ArrowRight aria-hidden="true" className="h-4 w-4" /></Link>
            : <span className="text-muted">No other {label} are waiting.</span>}
        <Link to={listPath || requestsPath(type)} className={textLinkClass}>Back to requests</Link>
      </p>
    </div>
  );
}

// A conflict or failed save, next to the decision.
export function DecisionProblem({ children }) {
  if (!children) return null;
  return <p role="alert" className="font-semibold text-maroon">{children}</p>;
}

// events: [{ key, title, by, at, note }], oldest first.
// The request's history as a card, like the notifications page: a timeline down the left, newest first, each entry
// with what happened, who did it, when, and its note. `events` come oldest first from the pages.
export function HistoryDetails({ events }) {
  const newestFirst = [...events].reverse();
  return (
    <section aria-labelledby="request-history-title" className="data-card sm:p-6">
      <h2 id="request-history-title" className="font-serif text-xl font-semibold text-ink">History</h2>
      {events.length ? (
        <ol className="ml-1.5 mt-3 border-l border-[#c4c8d8] pl-6">
          {newestFirst.map((event) => (
            <li key={event.key} className="relative border-b border-rule py-3 last:border-b-0">
              <span aria-hidden="true" className="absolute top-[1.2rem] h-2.5 w-2.5 rounded-full border border-indigo-600 bg-white" style={{ left: 'calc(-1.5rem - 0.3125rem - 0.5px)' }} />
              <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
                <p className="text-[15px] text-ink"><span className="font-semibold">{event.title}</span>{event.by && <span className="text-muted"> · {event.by}</span>}</p>
                <p className="text-sm tabular-nums text-muted">{event.at}</p>
              </div>
              {event.note && <p className="mt-1 whitespace-pre-wrap break-words text-sm text-muted">{event.note}</p>}
            </li>
          ))}
        </ol>
      ) : <p className="mt-2 text-muted">No history recorded.</p>}
    </section>
  );
}

export function ReviewLoading({ label = 'Loading the request…' }) {
  return <p role="status" className="py-8 text-muted">{label}</p>;
}

// The whole request is unavailable (not found, or failed to load): one heading, the reason, and a way on.
export function ReviewUnavailable({ backTo, backLabel, title, message, onRetry }) {
  return (
    <div role="alert" className="space-y-3">
      <ReviewHeader backTo={backTo} backLabel={backLabel} />
      <h1 className="font-serif text-4xl font-semibold text-ink">{title}</h1>
      <p className="max-w-prose text-muted">{message}</p>
      {onRetry && <button type="button" onClick={onRetry} className={textLinkClass}>Try again</button>}
    </div>
  );
}
