// The pieces every request list is built from, so the five request types on the Coordinator's Requests page
// (and the Advisor's own lists) filter, read and page the same way:
//   StatusFilter  2-5 statuses as one segmented row (the selection rule: few options -> segmented)
//   FilterBar     search + Advisor, "More filters" for the rest (dates, settlement), chips for hidden filters
//   RequestTable  Student · Request · Advisor · Submitted · Status; the whole row opens the request
//   Pager         Previous / Next with "Page x of y"
import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, Loader2, Search, X } from 'lucide-react';
import { controlClass, textLinkClass } from '../ui/oxford';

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

// search: { value, onChange, label, placeholder }; advisor: { value, onChange, options, error, onRetry } (optional)
// fields: extra always-visible filters; more: filters behind "More filters"; chips: [{ key, label, onRemove }]
export function FilterBar({ status, search, advisor, fields, more, moreCount = 0, chips = [], canClear, onClear, dateError }) {
  const searchId = useId();
  const advisorId = useId();
  const moreId = useId();
  const [open, setOpen] = useState(moreCount > 0);
  const hiddenChips = open ? [] : chips;

  return (
    <div className="space-y-4">
      {status}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        {search && (
          <div className="min-w-[16rem] flex-[2_1_20rem]">
            {/* The placeholder says what to type; the label stays for screen readers. */}
            <label htmlFor={searchId} className="sr-only">{search.label || 'Search'}</label>
            <div className="relative">
              <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
              <input id={searchId} type="search" maxLength={search.maxLength || 100} value={search.value} onChange={(event) => search.onChange(event.target.value)} placeholder={search.placeholder} className={`${controlClass()} pl-9`} />
            </div>
          </div>
        )}
        {advisor && (
          <div className="min-w-[12rem] flex-[1_1_14rem]">
            <label htmlFor={advisorId} className="sr-only">Advisor</label>
            <select id={advisorId} value={advisor.value} onChange={(event) => advisor.onChange(event.target.value)} className={controlClass()}>
              <option value="">All advisors</option>
              {advisor.options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </div>
        )}
        {fields}
        {more && (
          <button type="button" aria-expanded={open} aria-controls={moreId} onClick={() => setOpen((value) => !value)} className={textLinkClass}>
            More filters{moreCount > 0 ? ` (${moreCount})` : ''}
            <ChevronDown aria-hidden="true" className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} />
          </button>
        )}
      </div>
      {more && open && <div id={moreId} className="flex flex-wrap items-start gap-x-4 gap-y-3 [&>*]:w-full sm:[&>*]:w-52">{more}</div>}
      {dateError && <p role="alert" className="text-sm font-semibold text-maroon">{dateError}</p>}
      {advisor?.error && (
        <p role="alert" className="flex flex-wrap items-center gap-x-3 text-sm text-maroon">
          {advisor.error}
          <button type="button" onClick={advisor.onRetry} className={textLinkClass}>Try again</button>
        </p>
      )}
      {(hiddenChips.length > 0 || canClear) && (
        <div className="flex flex-wrap items-center gap-2">
          {hiddenChips.map((chip) => (
            <button key={chip.key} type="button" onClick={chip.onRemove} className="inline-flex min-h-8 items-center gap-1.5 rounded-sm border border-rule bg-white px-2.5 text-sm text-ink hover:border-[#75818a]">
              {chip.label}<X aria-hidden="true" className="h-3.5 w-3.5 text-muted" /><span className="sr-only">: remove this filter</span>
            </button>
          ))}
          {canClear && <button type="button" onClick={onClear} className={textLinkClass}>Clear filters</button>}
        </div>
      )}
    </div>
  );
}

// "12 requests" / "Loading requests…"; announced to screen readers.
export function ResultLine({ loading, count, noun = 'request', hidden }) {
  return (
    <p aria-live="polite" className="flex min-h-6 items-center text-sm text-muted">
      {!hidden && (loading
        ? <><Loader2 aria-hidden="true" className="mr-1.5 h-4 w-4 motion-safe:animate-spin text-indigo-600" />Loading {noun}s…</>
        : `${count} ${count === 1 ? noun : `${noun}s`}`)}
    </p>
  );
}

const STATUS_TONES = {
  pending: 'bg-indigo-600', submitted: 'bg-indigo-600',
  approved: 'bg-emerald-700', accepted: 'bg-emerald-700',
  rejected: 'bg-maroon', withdrawn: 'bg-muted',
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

const th = 'px-3 py-3 text-left text-sm font-semibold text-indigo-600 first:pl-1 last:pr-1';
const td = 'px-3 py-4 align-top first:pl-1 last:pr-1';

// rows: [{ id, to, state, student: { name, studentId }, request: { title, detail }, advisor, submitted, status: { value, label }, openLabel }]
export function RequestTable({ caption, rows, loading, error, onRetry, empty, requestHeading = 'Request', showAdvisor = true }) {
  if (error) {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-x-4 border-y border-rule py-4">
        <p className="font-semibold text-maroon">{error}</p>
        {onRetry && <button type="button" onClick={onRetry} className={textLinkClass}>Try again</button>}
      </div>
    );
  }
  if (loading && !rows.length) {
    return <div role="status" aria-label="Loading requests" className="space-y-px border-t-2 border-indigo-600">{[0, 1, 2].map((row) => <div key={row} className="h-16 border-b border-rule bg-white/60 motion-safe:animate-pulse" />)}</div>;
  }
  return (
    <div className={`overflow-x-auto transition-opacity ${loading ? 'opacity-60' : ''}`}>
      <table aria-busy={loading} className="w-full min-w-[44rem] border-t-2 border-indigo-600 text-[15px]">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-[#75818a]">
            <th scope="col" className={th}>Student</th>
            <th scope="col" className={th}>{requestHeading}</th>
            {showAdvisor && <th scope="col" className={th}>Advisor</th>}
            <th scope="col" className={th}>Submitted</th>
            <th scope="col" className={th}>Status</th>
          </tr>
        </thead>
        <tbody>
          {!rows.length ? (
            <tr className="border-b border-rule"><td colSpan={showAdvisor ? 5 : 4} className={`${td} text-muted`}>{empty}</td></tr>
          ) : rows.map((row) => (
            <tr key={row.id} className="relative border-b border-rule transition-colors hover:bg-white focus-within:bg-white">
              <td className={`${td} min-w-[11rem]`}>
                {/* The name link stretches over the whole row, so the row opens the request and keyboard users get one stop per row. */}
                <Link to={row.to} state={row.state} className="font-semibold text-ink after:absolute after:inset-0 after:content-[''] hover:underline hover:decoration-1 hover:underline-offset-4 focus-visible:outline-none focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-indigo-600">
                  {row.student.name}<span className="sr-only">: {row.openLabel || 'open the request'}</span>
                </Link>
                <span className="mt-0.5 block text-sm tabular-nums text-muted">{row.student.studentId || 'ID not recorded'}</span>
              </td>
              <td className={`${td} min-w-[12rem]`}>
                <span className="block text-ink">{row.request.title}</span>
                {row.request.detail && <span className="mt-0.5 block text-sm text-muted">{row.request.detail}</span>}
              </td>
              {showAdvisor && <td className={`${td} min-w-[10rem] text-ink`}>{row.advisor || <span className="text-muted">Not recorded</span>}</td>}
              <td className={`${td} whitespace-nowrap tabular-nums text-ink`}>{row.submitted}</td>
              <td className={td}><StatusText status={row.status.value} label={row.status.label} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Pager({ page, totalPages, onPage, disabled }) {
  if (!totalPages || totalPages <= 1) return null;
  return (
    <nav aria-label="Request pages" className="flex flex-wrap items-center justify-end gap-x-5">
      <button type="button" disabled={disabled || page <= 1} onClick={() => onPage(page - 1)} className={textLinkClass}>Previous</button>
      <span className="text-sm tabular-nums text-muted">Page {page} of {totalPages}</span>
      <button type="button" disabled={disabled || page >= totalPages} onClick={() => onPage(page + 1)} className={textLinkClass}>Next</button>
    </nav>
  );
}
