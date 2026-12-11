// The pieces every request list is built from, so the five request types on the Coordinator's Requests page
// (and the Advisor's own lists) filter, read and page the same way:
//   StatusFilter  2-5 statuses as one segmented row (the selection rule: few options -> segmented)
//   FilterBar     search + Advisor, "More filters" for the rest (dates, settlement), chips for hidden filters
//   RequestTable  Student · Request · Advisor · Submitted · Status in a white card (the admin list look: count line,
//                 navy-ruled header band); the whole row opens the request
//   Pager         numbered pages (← 1 2 3 … →), REQUEST_PAGE_SIZE requests a page
import { useId, useState } from 'react';
export { REQUEST_PAGE_SIZE } from '../../utils/requestStatus';
import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowRight, ChevronDown, Loader2, Search, X } from 'lucide-react';
import { textLinkClass } from '../ui/oxford';
import SharedFilterBar from '../ui/FilterBar';
import { SelectField, TextField } from '../ui/FormFields';
import '../ui/RecordTable.css';
import '../ui/DataCard.css';
import './RequestList.css';

export function StatusFilter({ label = 'Status', options, value, onChange }) {
  return (
    <div role="group" aria-label={label} className="inline-flex max-w-full flex-wrap border border-[#75818a] bg-white">
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(option.value)}
            className={`min-h-10 border-r border-[#75818a] px-4 text-sm font-semibold transition-colors last:border-r-0 focus-visible:relative focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 ${
              selected ? 'bg-indigo-600 text-white' : 'text-ink hover:bg-indigo-50'
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

// Built on the shared filter bar (components/ui/FilterBar.jsx): search on the left, the criteria grid on the right,
// "More filters" and "Clear filters" underneath. Opening "More filters" adds the less-used filters to the same grid;
// while it is closed, the ones that are set show as removable chips.
// search: { value, onChange, label, placeholder }; advisor: { value, onChange, options, error, onRetry } (optional)
// fields: extra always-visible filters; more: filters behind "More filters"; chips: [{ key, label, onRemove }]
// statusBelow: the status row sits under the filter box (the standard on every list); false puts it above.
// stretch: the fields share the whole width of the box (one row where they fit) instead of fixed-width columns.
export function FilterBar({ status, statusBelow = true, search, advisor, fields, more, moreCount = 0, chips = [], canClear, onClear, dateError, label = 'Filters', stretch = false }) {
  const [toggled, setOpen] = useState(moreCount > 0);
  const moreId = useId();
  // With nothing else in the box, the extra filters are the filters: show them, no "More filters" toggle.
  const onlyMore = Boolean(more) && !search && !advisor && !fields;
  const open = onlyMore || toggled;
  const hiddenChips = open ? [] : chips;
  const clearButton = (
    <button type="button" onClick={onClear} disabled={!canClear} aria-hidden={!canClear} tabIndex={canClear ? 0 : -1} className={`${textLinkClass} ml-auto ${canClear ? '' : 'invisible'}`}>Clear filters</button>
  );

  return (
    <div className={`list-filters space-y-3 ${stretch ? 'list-filters--stretch' : ''}`}>
      {!statusBelow && status}
      <SharedFilterBar
        label={label}
        search={search && (
          <TextField
            appearance="filter"
            type="search"
            icon={Search}
            label={search.label || 'Search'}
            maxLength={search.maxLength || 100}
            value={search.value}
            onChange={search.onChange}
            placeholder={search.placeholder}
          />
        )}
        // Like the admin filter bars: "Clear filters" shows on its own line under the fields only when a filter is set,
        // so an unfiltered box is just its fields. With "More filters" it shares that toggle's line.
        secondaryControls={more && !onlyMore ? <>
          <button type="button" aria-expanded={open} aria-controls={moreId} onClick={() => setOpen((value) => !value)} className={textLinkClass}>
            {open ? 'Fewer filters' : `More filters${moreCount > 0 ? ` (${moreCount})` : ''}`}
            <ChevronDown aria-hidden="true" className={`h-4 w-4 motion-safe:transition-transform ${open ? 'rotate-180' : ''}`} />
          </button>
          {clearButton}
        </> : null}
        onClear={(!more || onlyMore) && canClear ? onClear : undefined}
      >
        {advisor && <SelectField appearance="filter" label="Advisor" value={advisor.value} onChange={advisor.onChange} options={advisor.options} placeholder="All advisors" />}
        {fields}
        {/* The extra filters start their own row (see RequestList.css). */}
        {more && <div id={moreId} className="list-filters__expansion" data-open={open} inert={!open}>
          <div className="list-filters__more">{more}</div>
        </div>}
      </SharedFilterBar>
      {statusBelow && status}
      {dateError && <p role="alert" className="text-sm font-semibold text-maroon">{dateError}</p>}
      {advisor?.error && (
        <p role="alert" className="flex flex-wrap items-center gap-x-3 text-sm text-maroon">
          {advisor.error}
          <button type="button" onClick={advisor.onRetry} className={textLinkClass}>Try again</button>
        </p>
      )}
      {hiddenChips.length > 0 && (
        <div className="flex flex-wrap items-center gap-2" aria-label="Active filters">
          {hiddenChips.map((chip) => (
            <button key={chip.key} type="button" onClick={chip.onRemove} className="inline-flex min-h-8 items-center gap-1.5 rounded-sm border border-rule bg-white px-2.5 text-sm text-ink hover:border-[#75818a]">
              {chip.label}<X aria-hidden="true" className="h-3.5 w-3.5 text-muted" /><span className="sr-only">: remove this filter</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// One labelled dropdown in the filter grid (options: [{ value, label }]).
export function FilterSelect({ label, value, placeholder = 'All', options, onChange }) {
  return <SelectField appearance="filter" label={label} value={value || ''} onChange={onChange} options={options} placeholder={placeholder} />;
}

// "12 requests" / "Loading requests…"; announced to screen readers.
export function ResultLine({ loading, count, noun = 'request', plural = `${noun}s`, hidden }) {
  return (
    <p aria-live="polite" className="request-result-line flex min-h-6 items-center text-sm text-muted">
      {!hidden && (loading
        ? <><Loader2 aria-hidden="true" className="mr-1.5 h-4 w-4 motion-safe:animate-spin text-indigo-600" />Loading {plural}…</>
        : `${count} ${count === 1 ? noun : plural}`)}
    </p>
  );
}

const STATUS_TONES = {
  pending: 'bg-indigo-600', submitted: 'bg-indigo-600',
  approved: 'bg-emerald-700', accepted: 'bg-emerald-700',
  rejected: 'bg-maroon', withdrawn: 'bg-muted',
  // Student workflow (Req 6): navy = waiting on someone, green = done, maroon = expired, grey = not started.
  pending_approval: 'bg-indigo-600', change_request_pending: 'bg-indigo-600', awaiting_payment_choice: 'bg-indigo-600',
  ready_for_student_review: 'bg-indigo-600', ready_to_process: 'bg-indigo-600', swap_request_open: 'bg-indigo-600',
  processed: 'bg-emerald-700', schedule_assigned: 'bg-emerald-700', swap_completed: 'bg-emerald-700',
  deferred_to_next_installment: 'bg-emerald-700', swap_expired: 'bg-maroon',
  // Schedule templates and offerings.
  published: 'bg-emerald-700', draft: 'bg-indigo-600',
  // Academic terms and user accounts.
  current: 'bg-emerald-700', upcoming: 'bg-indigo-600', ended: 'bg-muted', past: 'bg-muted',
  active: 'bg-emerald-700', inactive: 'bg-maroon',
  // Summer course registration (open, failed, cancelled and refunded reuse the tones below).
  confirmed: 'bg-emerald-700', registered: 'bg-indigo-600', balance_due: 'bg-indigo-600',
  paid: 'bg-emerald-700', paying: 'bg-muted',
  // Financial records.
  initiated: 'bg-indigo-600', succeeded: 'bg-emerald-700', settled: 'bg-emerald-700', outstanding: 'bg-indigo-600',
  failed: 'bg-maroon', cancelled: 'bg-muted', refunded: 'bg-muted', voided: 'bg-muted',
  // Bachelor cycles and topics (Sprint 3); draft, upcoming and withdrawn reuse the tones above.
  open: 'bg-emerald-700', ranking_only: 'bg-indigo-600', closed: 'bg-[#9a6700]', released: 'bg-emerald-700',
};

// Status as text with a small dot: the word carries the meaning, the dot only helps scanning.
export function StatusText({ status, label }) {
  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap text-ink">
      <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${STATUS_TONES[status] || 'bg-muted'}`} />
      {label}
    </span>
  );
}

// A request's decision in the request tables: a dot and the word, like StatusText, in the app's own colours: grey
// while it waits for a decision, the deep green used for success when approved / accepted, maroon when rejected,
// and the site's navy when withdrawn. The word carries the meaning.
const REQUEST_DOT_TONES = {
  pending: 'bg-gray-400', submitted: 'bg-gray-400',
  approved: 'bg-emerald-700', accepted: 'bg-emerald-700',
  rejected: 'bg-maroon',
  withdrawn: 'bg-indigo-600',
};

export function RequestStatus({ status, label }) {
  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap text-ink">
      <span aria-hidden="true" className={`h-2.5 w-2.5 shrink-0 rounded-full ${REQUEST_DOT_TONES[status] || 'bg-gray-400'}`} />
      {label}
    </span>
  );
}

// rows: [{ id, to, state, student: { name, studentId }, request: { title, detail }, advisor, submitted, status: { value, label }, openLabel }]
// count (optional): shows "N requests" (noun / plural) as the card's top line, like the admin lists. Pages that still
// render <ResultLine> above the table get the same joined look from RequestList.css.
// requestHeading: one heading, or several for several request columns (row.request is then an array of
// { title, detail }, e.g. Hours and Cost). widths (optional): a Tailwind width class per column, in order, for a
// type whose content needs other proportions; the default is the same on every type.
export function RequestTable({ caption, rows, loading, error, onRetry, empty, requestHeading = 'Request', showAdvisor = true, widths, count, noun = 'request', plural = `${noun}s` }) {
  const requestHeadings = Array.isArray(requestHeading) ? requestHeading : [requestHeading];
  const defaultWidths = showAdvisor
    ? ['w-[22%]', 'w-[33%]', 'w-[18%]', 'w-[15%]', 'w-[12%]']
    : ['w-[26%]', 'w-[42%]', 'w-[18%]', 'w-[14%]'];
  const w = widths || defaultWidths;
  const columnCount = 3 + requestHeadings.length + (showAdvisor ? 1 : 0);
  if (error) {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-x-4 border-y border-rule bg-white px-4 py-4">
        <p className="font-semibold text-maroon">{error}</p>
        {onRetry && <button type="button" onClick={onRetry} className={textLinkClass}>Try again</button>}
      </div>
    );
  }
  if (loading && !rows.length) {
    return <div role="status" aria-label="Loading requests" className="data-card request-card space-y-px">{[0, 1, 2].map((row) => <div key={row} className="h-16 border-b border-rule bg-gray-50 motion-safe:animate-pulse" />)}</div>;
  }
  return (
    <div className={`data-card record-table-surface request-card transition-opacity ${loading ? 'opacity-60' : ''}`}>
      {count != null && <p aria-live="polite" className="mb-3 text-sm text-muted">{count} {count === 1 ? noun : plural}</p>}
      <div className="relative overflow-x-auto" role="region" aria-label={caption} tabIndex={0}>
        {/* Fixed proportions, the same on every request type, so the columns don't move when switching tabs. */}
        <table aria-busy={loading} className="record-table min-w-[50rem] table-fixed">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr>
              <th scope="col" className={w[0]}>Student</th>
              {requestHeadings.map((heading, i) => <th key={heading} scope="col" className={w[1 + i]}>{heading}</th>)}
              {showAdvisor && <th scope="col" className={w[1 + requestHeadings.length]}>Advisor</th>}
              <th scope="col" className={w[columnCount - 2]}>Submitted</th>
              <th scope="col" className={w[columnCount - 1]}>Status</th>
            </tr>
          </thead>
          <tbody>
            {!rows.length ? (
              <tr><td colSpan={columnCount} className="text-muted">{empty}</td></tr>
            ) : rows.map((row) => (
              <tr key={row.id} className="data-row-link relative">
                <td>
                  {/* The name link stretches over the whole row, so the row opens the request and keyboard users get one stop per row. */}
                  <Link to={row.to} state={row.state} className="block break-words font-semibold text-ink after:absolute after:inset-0 after:content-[''] hover:underline hover:decoration-1 hover:underline-offset-4 focus-visible:outline-none focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-indigo-600">
                    {row.student.name}<span className="sr-only">: {row.openLabel || 'open the request'}</span>
                  </Link>
                  <span className="mt-0.5 block text-sm tabular-nums text-muted">{row.student.studentId || 'ID not recorded'}</span>
                </td>
                {(Array.isArray(row.request) ? row.request : [row.request]).map((cell, i) => (
                  <td key={i}>
                    <span className="block break-words text-ink">{cell.title}</span>
                    {cell.detail && <span className="mt-0.5 block text-sm text-muted">{cell.detail}</span>}
                  </td>
                ))}
                {showAdvisor && <td className="break-words text-ink">{row.advisor || <span className="text-muted">Not recorded</span>}</td>}
                <td className="whitespace-nowrap tabular-nums text-ink">{row.submitted}</td>
                <td><RequestStatus status={row.status.value} label={row.status.label} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// Numbered pages under the table: ← 1 2 3 … 9 →. The first and last page, the current one and its neighbours are
// always shown; gaps become "…". Nothing shows while everything fits on one page.
// pageSize + onPageSize (optional, other lists only): a "Rows per page" choice on the left.
function pageNumbers(page, totalPages) {
  const wanted = new Set([1, totalPages, page - 1, page, page + 1].filter((n) => n >= 1 && n <= totalPages));
  const sorted = [...wanted].sort((a, b) => a - b);
  return sorted.flatMap((n, i) => (i > 0 && n - sorted[i - 1] > 1 ? [`gap-${n}`, n] : [n]));
}

export function Pager({ page, totalPages, onPage, disabled, pageSize, onPageSize, pageSizes = [25, 50, 100] }) {
  const paged = totalPages > 1;
  if (!paged && !onPageSize) return null;
  const step = 'grid min-w-9 h-9 place-items-center rounded-sm px-2 text-sm font-semibold tabular-nums transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-40';
  return (
    <div className="request-pager flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
      {onPageSize ? (
        <label className="flex items-center gap-3 text-sm text-muted">
          Rows per page
          <select value={String(pageSize)} onChange={(event) => onPageSize(event.target.value)} disabled={disabled} className="min-h-9 border border-[#75818a] bg-white px-2 text-sm text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600">
            {pageSizes.map((size) => <option key={size} value={size}>{size}</option>)}
          </select>
        </label>
      ) : <span />}
      {paged && (
        <nav aria-label="Pages" className="flex flex-wrap items-center gap-1">
          <button type="button" aria-label="Previous page" disabled={disabled || page <= 1} onClick={() => onPage(page - 1)} className={`${step} text-indigo-600 enabled:hover:bg-indigo-50`}>
            <ArrowLeft aria-hidden="true" className="h-4 w-4" />
          </button>
          {pageNumbers(page, totalPages).map((n) => (typeof n === 'string'
            ? <span key={n} aria-hidden="true" className="px-1 text-sm text-muted">…</span>
            : (
              <button
                key={n}
                type="button"
                aria-label={`Page ${n}`}
                aria-current={n === page ? 'page' : undefined}
                disabled={disabled && n !== page}
                onClick={() => { if (n !== page) onPage(n); }}
                className={`${step} ${n === page ? 'bg-indigo-600 text-white' : 'text-ink hover:bg-indigo-50'}`}
              >
                {n}
              </button>
            )))}
          <button type="button" aria-label="Next page" disabled={disabled || page >= totalPages} onClick={() => onPage(page + 1)} className={`${step} text-indigo-600 enabled:hover:bg-indigo-50`}>
            <ArrowRight aria-hidden="true" className="h-4 w-4" />
          </button>
        </nav>
      )}
    </div>
  );
}
