// Req 23: the offerings of a term, 10 to a page. A draft opens its setup where it was left (Req 22, 25);
// a published offering opens its page. Checkboxes select offerings for bulk publish / unpublish (Req 27).
// The class counts per type live on the offering's own page, not in this list.
import { Link, useNavigate } from 'react-router-dom';
import RecordPagination from '../ui/RecordPagination';
import SelectAllMenu from './SelectAllMenu';
import { setupPath } from './offeringSteps';
import { OFFERING_STATUS, groupLabel } from '../../constants/courseOfferings';
import '../ui/RecordTable.css';
import './OfferingsTable.css';

export const OFFERINGS_PER_PAGE = 10;

const checkboxClass = 'h-4 w-4 cursor-pointer rounded accent-[#121752] align-middle focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#121752]';
const bannerLinkClass = 'font-semibold text-[#121752] underline underline-offset-4 hover:text-indigo-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#121752]';

function StatusDot({ published }) {
  const label = published ? 'Published' : 'Draft';
  return (
    <span title={label} className="inline-flex">
      <span aria-hidden="true" className={`offering-status-dot offering-status-dot--${published ? 'published' : 'draft'}`} />
      <span className="sr-only">{label}</span>
    </span>
  );
}

function StatusLegend() {
  return (
    <ul aria-label="Status key" className="flex items-center gap-4 text-sm text-[#53606a]">
      <li className="inline-flex items-center gap-2"><StatusDot published />Published</li>
      <li className="inline-flex items-center gap-2"><StatusDot published={false} />Draft</li>
    </ul>
  );
}

// Top-left of the card: what is selected, with a shortcut to extend the selection to the whole list
// (or clear it). Blank while nothing is selected.
function SelectionSummary({ selectedCount, total, onSelectAll, onClear }) {
  if (!selectedCount) return <p aria-hidden="true" />;
  const everything = selectedCount === total;
  return (
    <p role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-[#20272e]">
      <span className="font-semibold tabular-nums">{everything ? `All ${total} selected` : `${selectedCount} selected`}</span>
      {!everything && <button type="button" onClick={onSelectAll} className={bannerLinkClass}>Select all {total}</button>}
      <button type="button" onClick={onClear} className={bannerLinkClass}>Clear selection</button>
    </p>
  );
}

export default function OfferingsTable({
  offerings, pageIndex, onPageChange, selectable, selected, onToggle, onToggleAll, linkState,
}) {
  const navigate = useNavigate();
  const pageCount = Math.max(1, Math.ceil(offerings.length / OFFERINGS_PER_PAGE));
  const page = Math.min(pageIndex, pageCount - 1);
  const first = page * OFFERINGS_PER_PAGE;
  const rows = offerings.slice(first, first + OFFERINGS_PER_PAGE);
  const allIds = offerings.map((o) => o._id);
  const pageIds = rows.map((o) => o._id);
  const pageSelected = rows.length > 0 && rows.every((o) => selected.has(o._id));
  const someSelected = !pageSelected && rows.some((o) => selected.has(o._id));
  const pathOf = (o) => (o.status === OFFERING_STATUS.DRAFT ? setupPath(o._id) : `/admin/offerings/${o._id}`);

  return (
    <div className="offerings-card record-table-surface">
      <div className="mb-3 flex min-h-6 flex-wrap items-center justify-between gap-x-6 gap-y-2">
        {selectable ? (
          <SelectionSummary
            selectedCount={selected.size}
            total={offerings.length}
            onSelectAll={() => onToggleAll(allIds, true)}
            onClear={() => onToggleAll(allIds, false)}
          />
        ) : <p aria-hidden="true" />}
        <StatusLegend />
      </div>

      <div className="relative overflow-x-auto" role="region" aria-label="Course offerings" tabIndex={0}>
        <table className="record-table min-w-[40rem] [&_th]:text-left">
          <caption className="sr-only">Course offerings</caption>
          <thead>
            <tr>
              {selectable && (
                <th scope="col" className="w-16">
                  <SelectAllMenu
                    checked={pageSelected}
                    indeterminate={someSelected}
                    total={offerings.length}
                    onTogglePage={() => (pageSelected ? onToggleAll(allIds, false) : onToggleAll(pageIds, true))}
                    onSelectPage={() => onToggleAll(pageIds, true)}
                    onSelectAll={() => onToggleAll(allIds, true)}
                    onSelectNone={() => onToggleAll(allIds, false)}
                  />
                </th>
              )}
              <th scope="col">Course</th>
              <th scope="col">Taken by</th>
              <th scope="col" className="w-56 !text-center">Seats taken</th>
              <th scope="col" className="w-20 !text-center">Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((o) => {
              const { summary } = o;
              const isSelected = selected.has(o._id);
              return (
                <tr
                  key={o._id}
                  onClick={() => navigate(pathOf(o), { state: linkState })}
                  className={`cursor-pointer transition-colors hover:bg-indigo-50 focus-within:bg-indigo-50 ${isSelected ? 'bg-indigo-50' : ''}`}
                >
                  {selectable && (
                    <td onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => onToggle(o._id)}
                        aria-label={`Select ${o.courseCode}`}
                        className={`mt-1 ${checkboxClass}`}
                      />
                    </td>
                  )}
                  <th scope="row" className="min-w-[14rem] !font-normal">
                    <Link
                      to={pathOf(o)}
                      state={linkState}
                      onClick={(e) => e.stopPropagation()}
                      className="font-semibold text-indigo-600 hover:underline hover:underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600"
                    >
                      {o.courseCode}
                    </Link>
                    <span className="block text-ink">{o.course?.name}</span>
                  </th>
                  <td className="min-w-[10rem]">
                    {o.eligibleGroups.length ? o.eligibleGroups.map(groupLabel).join(', ') : <span className="text-muted">Not set</span>}
                  </td>
                  <td className="whitespace-nowrap text-center tabular-nums">
                    {summary.sectionCount
                      ? (
                        <>
                          <span aria-hidden="true">{summary.assignedCount}/{summary.totalCapacity}</span>
                          <span className="sr-only">{summary.assignedCount} of {summary.totalCapacity}</span>
                        </>
                      )
                      : <span className="text-muted">–</span>}
                  </td>
                  <td className="text-center"><StatusDot published={o.status === OFFERING_STATUS.PUBLISHED} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {pageCount > 1 && <RecordPagination label="Offering pages" pageIndex={page} pageCount={pageCount} onPageChange={onPageChange} />}
    </div>
  );
}
