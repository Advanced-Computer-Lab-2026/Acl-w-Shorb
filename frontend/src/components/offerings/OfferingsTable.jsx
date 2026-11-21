// Req 23: the offerings of a term. Click a row (or its course code) to open the offering.
// Checkboxes select offerings for bulk publish / unpublish (Req 27).
import { Link } from 'react-router-dom';
import { AlertTriangle, ChevronRight } from 'lucide-react';
import OfferingStatusBadge from './OfferingStatusBadge';
import CapacityBar from './CapacityBar';
import { SLOT_TYPES, SLOT_TYPE_LABELS, groupLabel, courseSlotTypes } from '../../constants/courseOfferings';

const SHORT = { lecture: 'Lec', tutorial: 'Tut', lab: 'Lab' };

function SlotCounts({ offering }) {
  const counts = offering.summary.slotCounts;
  const types = SLOT_TYPES.filter((t) => counts[t] > 0 || courseSlotTypes(offering.course).includes(t));
  if (!types.length) return <span className="text-gray-400">No slots needed</span>;
  return (
    <div className="flex flex-wrap gap-1.5">
      {types.map((t) => (offering.missingComponents.includes(t) ? (
        <span key={t} className="inline-flex items-center gap-1 whitespace-nowrap rounded-md bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800 ring-1 ring-inset ring-amber-200" title={`No ${t} group yet`}>
          <AlertTriangle className="h-3 w-3" />
          {SHORT[t]} missing
        </span>
      ) : (
        <span key={t} className="whitespace-nowrap rounded-md bg-gray-100 px-2 py-0.5 text-xs font-semibold tabular-nums text-gray-700" title={`${counts[t]} ${SLOT_TYPE_LABELS[t].toLowerCase()} group(s)`}>
          {SHORT[t]} {counts[t]}
        </span>
      )))}
    </div>
  );
}

export default function OfferingsTable({
  offerings, selectable, selected, onToggle, onToggleAll, linkTo, onOpen,
}) {
  const allSelected = offerings.length > 0 && offerings.every((o) => selected.has(o._id));
  const someSelected = !allSelected && offerings.some((o) => selected.has(o._id));

  return (
    <div className="relative overflow-x-auto">
      <table className="w-full min-w-[60rem] divide-y divide-gray-200 text-sm">
        <thead className="whitespace-nowrap bg-gray-50 text-left text-xs font-medium uppercase tracking-wider text-gray-700">
          <tr>
            {selectable && (
              <th scope="col" className="w-12 py-3 pl-5 pr-2">
                <input
                  type="checkbox"
                  checked={allSelected}
                  ref={(el) => { if (el) el.indeterminate = someSelected; }}
                  onChange={() => onToggleAll(!allSelected)}
                  aria-label="Select all listed offerings"
                  className="h-4 w-4 cursor-pointer rounded accent-indigo-500"
                />
              </th>
            )}
            <th scope="col" className={`py-3 pr-4 ${selectable ? 'pl-2' : 'pl-5'}`}>Course</th>
            <th scope="col" className="px-4 py-3">Eligible groups</th>
            <th scope="col" className="px-4 py-3">Instructors</th>
            <th scope="col" className="px-4 py-3">Slots</th>
            <th scope="col" className="px-4 py-3">Seats assigned</th>
            <th scope="col" className="px-4 py-3">Status</th>
            <th scope="col" className="w-10 px-2 py-3"><span className="sr-only">Open</span></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100 bg-white">
          {offerings.map((o) => {
            const isSelected = selected.has(o._id);
            return (
              <tr
                key={o._id}
                onClick={() => onOpen(o)}
                className={`cursor-pointer align-top transition-colors ${isSelected ? 'bg-indigo-50/60' : 'hover:bg-gray-50'}`}
              >
                {selectable && (
                  <td className="py-4 pl-5 pr-2" onClick={(e) => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => onToggle(o._id)}
                      aria-label={`Select ${o.courseCode}`}
                      className="h-4 w-4 cursor-pointer rounded accent-indigo-600"
                    />
                  </td>
                )}
                <td className={`py-4 pr-4 ${selectable ? 'pl-2' : 'pl-5'}`}>
                  <Link
                    to={linkTo(o)}
                    onClick={(e) => e.stopPropagation()}
                    className="rounded font-semibold text-gray-900 hover:text-indigo-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                  >
                    {o.courseCode}
                  </Link>
                  <p className="min-w-[11rem] max-w-[16rem] text-gray-500">{o.course?.name}</p>
                </td>
                <td className="px-4 py-4">
                  {o.eligibleGroups.length ? (
                    <div className="flex max-w-[14rem] flex-wrap gap-1">
                      {o.eligibleGroups.map((g) => (
                        <span key={`${g.major}-${g.semester}`} className="whitespace-nowrap rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-semibold text-indigo-700">
                          {groupLabel(g)}
                        </span>
                      ))}
                    </div>
                  ) : <span className="text-gray-400">None</span>}
                </td>
                <td className="px-4 py-4 text-gray-700">
                  {o.instructors.length
                    ? <span className="block max-w-[12rem] [overflow-wrap:anywhere]">{o.instructors.map((i) => i.fullName).join(', ')}</span>
                    : <span className="text-gray-400">Not assigned</span>}
                </td>
                <td className="px-4 py-4"><SlotCounts offering={o} /></td>
                <td className="px-4 py-4">
                  {o.summary.sectionCount
                    ? <CapacityBar assigned={o.summary.assignedCount} capacity={o.summary.totalCapacity} remaining={o.summary.remainingCapacity} />
                    : <span className="text-gray-400">No slots yet</span>}
                </td>
                <td className="px-4 py-4"><OfferingStatusBadge status={o.status} /></td>
                <td className="px-2 py-4 text-gray-300"><ChevronRight className="h-5 w-5" /></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
