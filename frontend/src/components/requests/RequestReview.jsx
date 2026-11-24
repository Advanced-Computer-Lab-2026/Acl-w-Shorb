// The page for one request, the same for every request type the Coordinator decides on. It reads top to bottom
// in the order a decision is made, without numbering it:
//   header     back link, what is asked (title), who for and its status (one line)
//   facts      one row of the facts that matter, the advisor's or student's own words, links to the record
//   evidence   one section for what this type needs checked (slot table, what changes, cost, plan)
//   Decision   note + Reject / Approve, always last and in the same place; after deciding, the next request
//   History    collapsed
import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, ChevronRight, X } from 'lucide-react';
import { StatusText } from './RequestList';
import { controlClass, primaryButtonClass, secondaryButtonClass, textLinkClass } from '../ui/oxford';
import { COORDINATOR_REQUEST_TYPES, requestsPath } from '../../constants/coordinatorRequests';
import useNextPending from '../../hooks/useNextPending';

// meta: short parts of the line under the title, e.g. ['Omar Zaki', '57-2468'].
export function ReviewHeader({ backTo, backLabel = 'Back to requests', title, meta = [], status }) {
  return (
    <header className="space-y-4">
      <Link to={backTo} className={textLinkClass}><ArrowLeft aria-hidden="true" className="h-4 w-4" />{backLabel}</Link>
      {title && (
        <div>
          <h1 className="break-words font-serif text-4xl font-semibold leading-tight text-ink">{title}</h1>
          <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-muted">
            {meta.filter(Boolean).map((part, index) => (
              <span key={index} className="tabular-nums">{index > 0 && <span aria-hidden="true" className="mr-3">·</span>}{part}</span>
            ))}
            {status && <span className="font-semibold"><span aria-hidden="true" className="mr-3 font-normal text-muted">·</span><span className="sr-only">Status: </span><StatusText status={status.value} label={status.label} /></span>}
          </p>
        </div>
      )}
    </header>
  );
}

export function Facts({ children }) {
  return <dl className="flex flex-wrap gap-x-12 gap-y-4">{children}</dl>;
}

export function Fact({ label, children }) {
  return (
    <div className="min-w-0">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="mt-0.5 break-words text-ink">{children}</dd>
    </div>
  );
}

// Someone's own words (the advisor's explanation, the student's note), set apart by a thin rule.
export function Quote({ label, children }) {
  return (
    <figure className="max-w-prose border-l border-rule pl-4">
      <blockquote className="whitespace-pre-wrap break-words text-ink">{children}</blockquote>
      <figcaption className="mt-1 text-sm text-muted">{label}</figcaption>
    </figure>
  );
}

// Links to the student's record, so the facts can be checked without losing the request.
export function StudentLinks({ studentId, links = ['profile', 'schedule', 'academic-history'] }) {
  const labels = { profile: 'Advising profile', schedule: 'Schedule', 'academic-history': 'Academic history', '': 'Student overview' };
  return (
    <p className="flex flex-wrap gap-x-6">
      {links.map((link) => <Link key={link} to={`/students/${studentId}${link ? `/${link}` : ''}`} className={textLinkClass}>{labels[link]}</Link>)}
    </p>
  );
}

export function Section({ title, children, id }) {
  const headingId = id || `section-${title.toLowerCase().replace(/\W+/g, '-')}`;
  return (
    <section aria-labelledby={headingId} className="space-y-4">
      <h2 id={headingId} className="font-serif text-2xl font-semibold text-ink">{title}</h2>
      {children}
    </section>
  );
}

// The decision while the request is waiting. Whether the note is required comes from each type's requirement.
export function DecisionForm({
  note, onNote, noteError, noteRequired, noteMax = 2000, busy, hint,
  rejectLabel = 'Reject', approveLabel = 'Approve', onReject, onApprove, approveDisabled, rejectDisabled,
}) {
  const nearLimit = note.length > noteMax - 200;
  const message = noteError || [noteRequired ? 'Required' : 'Optional', nearLimit && `${note.length}/${noteMax}`].filter(Boolean).join(' · ');
  return (
    <div className="max-w-3xl space-y-4">
      {hint && <p className="text-muted">{hint}</p>}
      <div>
        <label htmlFor="decision-note" className="sr-only">Response note</label>
        <textarea
          id="decision-note"
          rows={3}
          maxLength={noteMax}
          value={note}
          disabled={busy}
          placeholder="Response note"
          onChange={(event) => onNote(event.target.value)}
          aria-invalid={Boolean(noteError)}
          aria-describedby="decision-note-hint"
          className={`${controlClass(Boolean(noteError))} resize-y py-2.5 leading-6`}
        />
        <p id="decision-note-hint" className={`mt-1 text-sm ${noteError ? 'font-semibold text-maroon' : 'text-muted'}`}>{message}</p>
      </div>
      <div className="flex flex-wrap justify-end gap-3">
        <button type="button" onClick={onReject} disabled={busy || rejectDisabled} className={secondaryButtonClass}><X aria-hidden="true" className="h-4 w-4" />{rejectLabel}</button>
        <button type="button" onClick={onApprove} disabled={busy || approveDisabled} className={primaryButtonClass}><Check aria-hidden="true" className="h-4 w-4" />{approveLabel}</button>
      </div>
    </div>
  );
}

// The decision once it is made (by anyone): what happened, who, and their note.
export function DecisionRecord({ outcome, by, at, note }) {
  return (
    <div className="max-w-prose space-y-3">
      <p className="text-ink">{outcome}</p>
      {note && <Quote label={[by, at].filter(Boolean).join(' · ') || 'Response note'}>{note}</Quote>}
      {!note && (by || at) && <p className="text-sm text-muted">{[by, at].filter(Boolean).join(' · ')}</p>}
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
export function HistoryDetails({ events }) {
  return (
    <details className="group">
      <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-sm font-semibold text-indigo-600 marker:hidden">
        <ChevronRight aria-hidden="true" className="h-4 w-4 transition-transform group-open:rotate-90" />
        History ({events.length})
      </summary>
      {events.length ? (
        <ol className="max-w-3xl divide-y divide-rule">
          {events.map((event) => (
            <li key={event.key} className="grid gap-x-6 gap-y-1 py-3 text-[15px] sm:grid-cols-[minmax(0,1fr)_auto]">
              <p className="text-ink"><span className="font-semibold">{event.title}</span>{event.by && <span className="text-muted"> · {event.by}</span>}</p>
              <p className="tabular-nums text-muted">{event.at}</p>
              {event.note && <p className="whitespace-pre-wrap break-words text-ink sm:col-span-2">{event.note}</p>}
            </li>
          ))}
        </ol>
      ) : <p className="text-muted">No history recorded.</p>}
    </details>
  );
}

// The page body: generous space between the parts instead of dividing lines; one rule above the decision.
export function ReviewBody({ children }) {
  return <div className="min-w-0 space-y-10">{children}</div>;
}

export function DecisionArea({ children }) {
  return <div className="space-y-4 border-t border-rule pt-8">{children}</div>;
}

export function ReviewLoading({ label = 'Loading the request…' }) {
  return <p role="status" className="py-8 text-muted">{label}</p>;
}

// The whole request is unavailable (not found, or failed to load): one heading, the reason, and a way on.
export function ReviewUnavailable({ backTo, title, message, onRetry }) {
  return (
    <div role="alert" className="space-y-3">
      <ReviewHeader backTo={backTo} />
      <h1 className="font-serif text-4xl font-semibold text-ink">{title}</h1>
      <p className="max-w-prose text-muted">{message}</p>
      {onRetry && <button type="button" onClick={onRetry} className={textLinkClass}>Try again</button>}
    </div>
  );
}
