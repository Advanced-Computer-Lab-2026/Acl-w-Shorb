// Req 23: the offerings of a term, one compact row each. Click a row to open the offering.
// Checkboxes select offerings for bulk publish / unpublish (Req 27).
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import OfferingStatusBadge from './OfferingStatusBadge';
import { SLOT_TYPES, SLOT_TYPE_LABELS, courseSlotTypes, groupLabel } from '../../constants/courseOfferings';

const SHORT = { lecture: 'Lec', tutorial: 'Tut', lab: 'Lab' };

function SlotCounts({ offering }) {
  const counts = offering.summary.slotCounts;
  const types = SLOT_TYPES.filter((t) => counts[t] > 0 || courseSlotTypes(offering.course).includes(t));
  if (!types.length) return <span className="text-gray-400">None needed</span>;
  return (
    <span className="flex flex-wrap gap-x-3 gap-y-1 whitespace-nowrap tabular-nums">
      {types.map((t) => (offering.missingComponents.includes(t) ? (
        <span key={t} className="font-semibold text-amber-700" title={`No ${SLOT_TYPE_LABELS[t].toLowerCase()} yet`}>
          {SHORT[t]} 0<span className="sr-only"> (missing)</span>
        </span>
      ) : (
        <span key={t} className="text-gray-700">
          <span className="text-gray-500">{SHORT[t]}</span> {counts[t]}
        </span>
      )))}
    </span>
  );
}

export default function OfferingsTable({
  offerings, selectable, selected, onToggle, onToggleAll, linkTo, onOpen,
}) {
  const allSelected = offerings.length > 0 && offerings.every((o) => selected.has(o._id));
  const someSelected = !allSelected && offerings.some((o) => selected.has(o._id));

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[48rem] text-left text-sm">
        <caption className="sr-only">Course offerings</caption>
        <thead className="border-b border-gray-200 bg-gray-50 text-gray-600">
          <tr>
            {selectable && (
              <th scope="col" className="w-12 py-3 pl-5 pr-2">
                <input
                  type="checkbox"
                  checked={allSelected}
                  ref={(el) => { if (el) el.indeterminate = someSelected; }}
                  onChange={() => onToggleAll(!allSelected)}
                  aria-label="Select all listed offerings"
                  className="h-4 w-4 cursor-pointer rounded accent-indigo-600"
                />
              </th>
            )}
            <th scope="col" className={`py-3 pr-4 font-semibold ${selectable ? 'pl-2' : 'pl-5'}`}>Course</th>
            <th scope="col" className="px-4 py-3 font-semibold">For</th>
            <th scope="col" className="px-4 py-3 font-semibold">Slots</th>
            <th scope="col" className="px-4 py-3 text-right font-semibold">Seats taken</th>
            <th scope="col" className="px-4 py-3 font-semibold">Status</th>
            <th scope="col" className="w-10 px-2 py-3"><span className="sr-only">Open</span></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {offerings.map((o) => {
            const isSelected = selected.has(o._id);
            const { summary } = o;
            return (
              <tr
                key={o._id}
                onClick={() => onOpen(o)}
                className={`group cursor-pointer transition-colors ${isSelected ? 'bg-indigo-50/60' : 'hover:bg-gray-50'}`}
              >
                {selectable && (
                  <td className="py-3 pl-5 pr-2" onClick={(e) => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => onToggle(o._id)}
                      aria-label={`Select ${o.courseCode}`}
                      className="h-4 w-4 cursor-pointer rounded accent-indigo-600"
                    />
                  </td>
                )}
                <td className={`py-3 pr-4 ${selectable ? 'pl-2' : 'pl-5'}`}>
                  <Link
                    to={linkTo(o)}
                    onClick={(e) => e.stopPropagation()}
                    className="rounded font-semibold text-gray-950 hover:text-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                  >
                    {o.courseCode}
                  </Link>
                  <span className="ml-2 text-gray-500">{o.course?.name}</span>
                </td>
                <td className="px-4 py-3 text-gray-700">
                  {o.eligibleGroups.length
                    ? o.eligibleGroups.map(groupLabel).join(', ')
                    : <span className="text-gray-400">No groups</span>}
                </td>
                <td className="px-4 py-3"><SlotCounts offering={o} /></td>
                <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">
                  {summary.sectionCount ? (
                    <>
                      <span className="font-semibold text-gray-900">{summary.assignedCount}</span>
                      <span className="text-gray-500"> / {summary.totalCapacity}</span>
                    </>
                  ) : <span className="text-gray-400">–</span>}
                </td>
                <td className="px-4 py-3"><OfferingStatusBadge status={o.status} /></td>
                <td className="px-2 py-3 text-gray-300 group-hover:text-indigo-500"><ChevronRight className="h-5 w-5" aria-hidden="true" /></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
