// The slot table shared by Req 47 (compare a slot-change request's alternatives) and Req 75-77 (assign or
// change an advising student's slot): the current slot first, then every alternative with its meetings,
// remaining seats and the clashes it would cause. The first column is supplied by the caller (a radio
// button, or Assign / Change / Remove buttons) through renderAction(slot, { current, reason }).
// Uses the shared record-table styles (navy top rule, quiet navy headings, thin row rules), like the admin tables.
import CapacityBar from '../offerings/CapacityBar';
import { meetingLabel } from '../../utils/slotChanges';
import { cohortLabel, slotTitle, unavailableReason } from '../../utils/slotOptions';
import '../ui/RecordTable.css';

// The first and last cells keep some padding so the tinted "Current" row does not touch its text.
const edge = '[&>:first-child]:!pl-3 [&>:last-child]:!pr-3';

function SlotRow({ courseCode, slot, current, highlighted, renderAction }) {
  const reason = current ? null : unavailableReason(slot);
  return (
    <tr className={`${edge} ${current ? 'bg-indigo-50' : highlighted ? 'bg-white' : ''}`}>
      <td className="w-28">
        <div className="flex flex-col items-start gap-2">
          {current && <span className="text-xs font-semibold text-indigo-600">Current</span>}
          {renderAction(slot, { current, reason })}
        </div>
      </td>
      <td className="min-w-[10rem]">
        <p className="whitespace-nowrap font-semibold text-ink">{slotTitle(courseCode, slot)}</p>
        {cohortLabel(slot.cohort) && <p className="whitespace-nowrap text-xs text-muted">{cohortLabel(slot.cohort)}</p>}
        {slot.instructor && <p className="text-xs text-muted">{slot.instructor}</p>}
      </td>
      <td className="text-sm text-ink">
        {slot.meetings.map((meeting, index) => <p key={index} className="whitespace-nowrap tabular-nums">{meetingLabel(meeting)}</p>)}
      </td>
      <td>
        <CapacityBar assigned={slot.assignedCount} capacity={slot.capacity} remaining={slot.remainingSeats} />
      </td>
      <td className="min-w-[8rem] text-sm">
        {slot.clashes.length ? (
          <ul className="space-y-1 text-maroon">
            {slot.clashes.map((clash) => <li key={`${clash.with}-${clash.when}`}>{clash.with} · {clash.when}</li>)}
          </ul>
        ) : <span className="text-emerald-800">No clashes</span>}
        {reason === 'Full' && <p className="mt-1 font-semibold text-maroon">No seats left</p>}
      </td>
    </tr>
  );
}

export default function SlotOptionsTable({
  courseCode, current, alternatives, caption, actionHeader = 'Select', renderAction, isHighlighted = () => false,
}) {
  return (
    <div className="record-table-surface overflow-x-auto" role="region" aria-label={caption} tabIndex={0}>
      <table className="record-table min-w-full text-left">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className={`${edge} [&>th]:text-left`}>
            <th scope="col" className="w-28">{actionHeader}</th>
            <th scope="col">Slot</th>
            <th scope="col">Meets</th>
            <th scope="col">Seats</th>
            <th scope="col">Clashes</th>
          </tr>
        </thead>
        <tbody>
          {current && <SlotRow courseCode={courseCode} slot={current} current renderAction={renderAction} />}
          {alternatives.map((slot) => (
            <SlotRow key={slot.id} courseCode={courseCode} slot={slot} highlighted={isHighlighted(slot)} renderAction={renderAction} />
          ))}
        </tbody>
      </table>
    </div>
  );
}
