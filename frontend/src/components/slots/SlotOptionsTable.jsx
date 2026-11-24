// The slot table shared by Req 47 (compare a slot-change request's alternatives) and Req 75-77 (assign or
// change an advising student's slot): the current slot first, then every alternative with its meetings,
// remaining seats and the clashes it would cause. The first column is supplied by the caller (a radio
// button, or Assign / Change / Remove buttons) through renderAction(slot, { current, reason }).
import Badge from '../ui/Badge';
import CapacityBar from '../offerings/CapacityBar';
import { meetingLabel } from '../../utils/slotChanges';
import { cohortLabel, slotTitle, unavailableReason } from '../../utils/slotOptions';

function SlotRow({ courseCode, slot, current, highlighted, renderAction }) {
  const reason = current ? null : unavailableReason(slot);
  return (
    <tr className={current ? 'bg-indigo-50' : highlighted ? 'bg-white' : undefined}>
      <td className="px-4 py-3 align-top">
        <div className="flex flex-col items-start gap-2">
          {current && <Badge color="indigo">Current</Badge>}
          {renderAction(slot, { current, reason })}
        </div>
      </td>
      <td className="min-w-[10rem] px-4 py-3 align-top">
        <p className="whitespace-nowrap font-medium text-ink">{slotTitle(courseCode, slot)}</p>
        {cohortLabel(slot.cohort) && <p className="whitespace-nowrap text-xs text-muted">{cohortLabel(slot.cohort)}</p>}
        {slot.instructor && <p className="text-xs text-muted">{slot.instructor}</p>}
      </td>
      <td className="px-4 py-3 align-top text-sm text-ink">
        {slot.meetings.map((meeting, index) => <p key={index} className="whitespace-nowrap">{meetingLabel(meeting)}</p>)}
      </td>
      <td className="px-4 py-3 align-top">
        <CapacityBar assigned={slot.assignedCount} capacity={slot.capacity} remaining={slot.remainingSeats} />
      </td>
      <td className="min-w-[8rem] px-4 py-3 align-top text-sm">
        {slot.clashes.length ? (
          <ul className="space-y-1 text-maroon">
            {slot.clashes.map((clash) => <li key={`${clash.with}-${clash.when}`}>{clash.with} · {clash.when}</li>)}
          </ul>
        ) : <span className="text-emerald-800">No clashes</span>}
        {reason === 'Full' && <p className="mt-1 font-medium text-maroon">No seats left</p>}
      </td>
    </tr>
  );
}

export default function SlotOptionsTable({
  courseCode, current, alternatives, caption, actionHeader = 'Select', renderAction, isHighlighted = () => false,
}) {
  return (
    <div className="overflow-x-auto">
      <table className="min-w-full border-t-2 border-indigo-600 text-left text-[15px]">
        <caption className="sr-only">{caption}</caption>
        <thead className="border-b border-[#75818a] text-sm font-semibold text-indigo-600">
          <tr>
            <th scope="col" className="w-28 px-4 py-3">{actionHeader}</th>
            <th scope="col" className="px-4 py-3">Slot</th>
            <th scope="col" className="px-4 py-3">Meets</th>
            <th scope="col" className="px-4 py-3">Seats</th>
            <th scope="col" className="px-4 py-3">Clashes</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-rule">
          {current && <SlotRow courseCode={courseCode} slot={current} current renderAction={renderAction} />}
          {alternatives.map((slot) => (
            <SlotRow key={slot.id} courseCode={courseCode} slot={slot} highlighted={isHighlighted(slot)} renderAction={renderAction} />
          ))}
        </tbody>
      </table>
    </div>
  );
}
