// Req 23: the offerings of a term, 10 to a page. A draft opens its setup where it was left (Req 22, 25);
// a published offering opens its page. Checkboxes select offerings for bulk publish / unpublish (Req 27).
import { Link, useNavigate } from 'react-router-dom';
import RecordPagination from '../ui/RecordPagination';
import { setupPath } from './offeringSteps';
import {
  OFFERING_STATUS, SLOT_TYPES, SLOT_TYPE_PLURALS, courseSlotTypes, groupLabel,
} from '../../constants/courseOfferings';
import '../ui/RecordTable.css';

export const OFFERINGS_PER_PAGE = 10;
const SHORT = { lecture: 'Lec', tutorial: 'Tut', lab: 'Lab' };

function Groups({ offering }) {
  const counts = offering.summary.slotCounts;
  const types = SLOT_TYPES.filter((t) => counts[t] > 0 || courseSlotTypes(offering.course).includes(t));
  if (!types.length) return <span className="text-muted">None needed</span>;
  return (
    <span className="whitespace-nowrap tabular-nums">
      {types.map((t, i) => (
        <span key={t} title={`${counts[t]} ${SLOT_TYPE_PLURALS[t].toLowerCase()}`}>
          {i > 0 && <span aria-hidden="true" className="text-muted"> · </span>}
          <span className="text-muted">{SHORT[t]}</span>{' '}
          <span className={offering.missingComponents.includes(t) ? 'font-semibold text-maroon' : 'text-ink'}>{counts[t]}</span>
        </span>
      ))}
    </span>
  );
}

function Status({ offering }) {
  const published = offering.status === OFFERING_STATUS.PUBLISHED;
  const missing = offering.missingComponents;
  return (
    <span className="block whitespace-nowrap">
      <span className="inline-flex items-center gap-2 text-ink">
        <span aria-hidden="true" className={`h-2 w-2 rounded-full ${published ? 'bg-emerald-700' : 'bg-muted'}`} />
        {published ? 'Published' : 'Draft'}
      </span>
      {!published && missing.length > 0 && (
        <span className="block text-sm text-muted">Needs {missing.map((t) => SLOT_TYPE_PLURALS[t].toLowerCase()).join(', ')}</span>
      )}
    </span>
  );
}

export default function OfferingsTable({
  offerings, pageIndex, onPageChange, selectable, selected, onToggle, onToggleAll, linkState,
}) {
  const navigate = useNavigate();
  const pageCount = Math.max(1, Math.ceil(offerings.length / OFFERINGS_PER_PAGE));
  const page = Math.min(pageIndex, pageCount - 1);
  const rows = offerings.slice(page * OFFERINGS_PER_PAGE, (page + 1) * OFFERINGS_PER_PAGE);
  const allSelected = rows.length > 0 && rows.every((o) => selected.has(o._id));
  const someSelected = !allSelected && rows.some((o) => selected.has(o._id));
  const pathOf = (o) => (o.status === OFFERING_STATUS.DRAFT ? setupPath(o._id) : `/admin/offerings/${o._id}`);

  return (
    <div className="record-table-surface">
      <div className="relative overflow-x-auto" role="region" aria-label="Course offerings" tabIndex={0}>
        <table className="record-table min-w-[48rem] [&_th]:text-left [&_.record-number]:!text-right">
          <caption className="sr-only">Course offerings</caption>
          <thead>
            <tr>
              {selectable && (
                <th scope="col" className="w-8">
                  <input
                    type="checkbox"
                    checked={allSelected}
                    ref={(el) => { if (el) el.indeterminate = someSelected; }}
                    onChange={() => onToggleAll(rows.map((o) => o._id), !allSelected)}
                    aria-label="Select the offerings on this page"
                    className="h-4 w-4 cursor-pointer accent-[#121752]"
                  />
                </th>
              )}
              <th scope="col">Course</th>
              <th scope="col">Taken by</th>
              <th scope="col">Groups</th>
              <th scope="col" className="record-number">Seats taken</th>
              <th scope="col">Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((o) => {
              const { summary } = o;
              return (
                <tr
                  key={o._id}
                  onClick={() => navigate(pathOf(o), { state: linkState })}
                  className={`cursor-pointer transition-colors hover:bg-indigo-50 focus-within:bg-indigo-50 ${selected.has(o._id) ? 'bg-indigo-50' : ''}`}
                >
                  {selectable && (
                    <td onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={selected.has(o._id)}
                        onChange={() => onToggle(o._id)}
                        aria-label={`Select ${o.courseCode}`}
                        className="mt-1 h-4 w-4 cursor-pointer accent-[#121752]"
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
                  <td><Groups offering={o} /></td>
                  <td className="record-number whitespace-nowrap">
                    {summary.sectionCount ? <>{summary.assignedCount}<span className="text-muted"> of {summary.totalCapacity}</span></> : <span className="text-muted">–</span>}
                  </td>
                  <td><Status offering={o} /></td>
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
