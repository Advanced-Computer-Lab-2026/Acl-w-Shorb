// Pieces shared by the Coordinator and Advisor dashboards (same look, different data and links).
import { Link } from 'react-router-dom';
import { ChevronRight, RefreshCw } from 'lucide-react';
import { formatDay, formatDeadline } from '../../constants/terms';
import { textLinkClass } from '../ui/oxford';
import Alert from '../ui/Alert';

export const sectionTitle = 'font-serif text-2xl font-semibold leading-tight text-ink';

// "Closed 14 Oct 2026" or "Open until 14 Oct 2026, 23:59".
const deadlineText = (open, at) => (at ? (open ? `Open until ${formatDeadline(at)}` : `Closed ${formatDay(at)}`) : 'Not set');

// Term name + advising/swap deadlines. className lets a page lay the facts out itself (default: its own row).
export function TermFacts({ term, className = 'mt-3 flex flex-wrap gap-x-10 gap-y-2' }) {
  if (!term) return null;
  const facts = [
    ['Term', term.name],
    ['Advising', deadlineText(term.advisingOpen, term.advisingClosesAt)],
    ['Schedule swaps', deadlineText(term.swapOpen, term.swapClosesAt)],
  ];
  return (
    <dl className={className}>
      {facts.map(([label, value]) => (
        <div key={label}>
          <dt className="text-sm text-muted">{label}</dt>
          <dd className="mt-0.5 text-base font-semibold text-indigo-600">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

// "Pending work" section: heading (+ optional link), a summary line and a framed five-column grid.
// items: [{ key, label, icon, to, count, statusText, highlight }] (highlight = dot + navy status text).
export function PendingGrid({ items, loading, summary, action }) {
  return (
    <section aria-labelledby="pending-work-heading">
      {action ? (
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 id="pending-work-heading" className={sectionTitle}>Pending work</h2>
          {action}
        </div>
      ) : (
        <h2 id="pending-work-heading" className={sectionTitle}>Pending work</h2>
      )}
      <p className="mt-0.5 text-muted">{summary}</p>

      {/* A framed five-column grid: every column reads label, number, status in the same place. */}
      <ul className="mt-5 grid grid-cols-1 divide-y divide-rule border border-t-4 border-rule border-t-indigo-600 sm:grid-cols-5 sm:divide-x sm:divide-y-0">
        {items.map(({ key, label, icon: Icon, to, count, statusText, highlight }) => (
          <li key={key}>
            <Link to={to} className="flex h-full flex-col p-5 transition-colors hover:bg-white focus:outline-none focus-visible:bg-white">
              <span className="flex items-center gap-2 text-sm font-semibold text-ink">
                <Icon className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />{label}
              </span>
              <span className="mt-3 block font-serif text-5xl font-semibold leading-none tabular-nums text-indigo-600">{loading ? '…' : count ?? '—'}</span>
              <span className={`mt-3 flex items-center gap-1.5 text-xs font-semibold ${highlight ? 'text-indigo-600' : 'text-muted'}`}>
                {highlight && <span className="size-1.5 rounded-full bg-indigo-600" aria-hidden="true" />}
                {statusText}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

// One "N students ..." line linking to a filtered list; renders nothing when the count is 0.
export function AttentionRow({ to, icon: Icon, count, text, tone }) {
  if (!count) return null;
  return (
    <li>
      <Link to={to} className="flex items-center gap-3 py-3.5 transition-colors hover:bg-white focus:outline-none focus-visible:bg-white">
        <Icon className={`h-5 w-5 shrink-0 ${tone}`} aria-hidden="true" />
        <span className="flex-1 text-sm text-ink"><b className="tabular-nums text-ink">{count}</b> {text}</span>
        <ChevronRight className="h-4 w-4 text-gray-400" aria-hidden="true" />
      </Link>
    </li>
  );
}

// Shell of "Students needing attention": heading + link, loading skeleton, error with retry; children = the loaded content.
export function StudentsPanel({ link, loading, error, onRetry, className = '', children }) {
  return (
    <section aria-labelledby="students-heading" className={`${className} lg:col-span-2`.trim()}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rule pb-3">
        <h2 id="students-heading" className={sectionTitle}>Students needing attention</h2>
        {link}
      </div>
      {loading && <div className="mt-3 space-y-2" role="status" aria-label="Loading students">{[0, 1, 2].map((i) => <div key={i} className="h-10 animate-pulse bg-gray-200/70" />)}</div>}
      {!loading && error && (
        <div className="mt-4 space-y-3">
          <Alert>{error}</Alert>
          <button type="button" onClick={onRetry} className={textLinkClass}><RefreshCw className="h-4 w-4" aria-hidden="true" />Try again</button>
        </div>
      )}
      {!loading && !error && children}
    </section>
  );
}

// "Students by workflow stage": rows of label + count. items: [{ key, to, label, count, title }].
export function StageList({ items }) {
  return (
    <ul className="mt-2 grid gap-x-8 sm:grid-cols-2 xl:grid-cols-3">
      {items.map(({ key, to, label, count, title }) => (
        <li key={key}>
          <Link to={to} title={title} className="flex items-baseline justify-between gap-3 border-b border-rule py-2 text-sm transition-colors hover:border-indigo-600 hover:text-indigo-700">
            <span className="text-ink">{label}</span>
            <b className="tabular-nums text-ink">{count}</b>
          </Link>
        </li>
      ))}
    </ul>
  );
}

// "Quick access" list; the 44px header row lines up with the students section beside it.
export function QuickAccess({ links }) {
  return (
    <section aria-labelledby="quick-heading">
      <div className="border-b border-rule pb-3">
        <h2 id="quick-heading" className={`${sectionTitle} flex min-h-11 items-center`}>Quick access</h2>
      </div>
      <ul className="divide-y divide-rule border-b border-rule">
        {links.map(({ to, label, hint }) => (
          <li key={to}>
            <Link to={to} className="group flex items-center gap-3 py-3 transition-colors hover:bg-white focus:outline-none focus-visible:bg-white">
              <span className="flex-1">
                <span className="block text-sm font-semibold text-ink group-hover:text-indigo-700">{label}</span>
                <span className="block text-xs text-muted">{hint}</span>
              </span>
              <ChevronRight className="h-4 w-4 text-gray-300 transition-colors group-hover:text-indigo-600" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
