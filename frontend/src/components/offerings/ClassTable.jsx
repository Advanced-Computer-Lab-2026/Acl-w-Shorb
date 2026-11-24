// Req 22, 23: the lecture, tutorial or lab groups of one type: group, day, times, room, instructor,
// maximum capacity, assigned students and the system-calculated remaining capacity.
// Used read-only on the offering page and the review step, and with row actions on the setup step.
import { DAY_SHORT, slotName, studyGroupName, labelHidesNumber } from '../../constants/courseOfferings';
import '../ui/RecordTable.css';

export default function ClassTable({
  caption, slots, offering, actions, highlightId,
}) {
  // Older lecture groups without their own instructor are taught by the offering's only doctor (backend effectiveInstructor).
  const doctors = offering.instructors.filter((i) => i.kind === 'doctor');
  const teacherOf = (slot) => slot.instructor?.fullName
    || (slot.type === 'lecture' && doctors.length === 1 ? `${doctors[0].fullName} (offering)` : null);

  return (
    <div className="record-table-surface relative overflow-x-auto" role="region" aria-label={caption} tabIndex={0}>
      {/* Fixed column widths, so the lecture, tutorial and lab tables line up one under the other. */}
      <table className="record-table min-w-[44rem] table-fixed [&_th]:text-left [&_.record-number]:!text-right">
        <caption className="sr-only">{caption}</caption>
        <colgroup>
          <col className="w-36" />
          <col className="w-64" />
          <col />
          <col className="w-20" />
          <col className="w-20" />
          <col className="w-20" />
          {actions && <col className="w-32" />}
        </colgroup>
        <thead>
          <tr>
            <th scope="col">Group</th>
            <th scope="col">When and where</th>
            <th scope="col">Instructor</th>
            <th scope="col" className="record-number">Taken</th>
            <th scope="col" className="record-number">Seats</th>
            <th scope="col" className="record-number">Left</th>
            {actions && <th scope="col"><span className="sr-only">Actions</span></th>}
          </tr>
        </thead>
        <tbody>
          {slots.map((slot) => {
            const teacher = teacherOf(slot);
            const extra = [labelHidesNumber(slot) && `No. ${slot.groupNumber}`, studyGroupName(slot)].filter(Boolean).join(' · ');
            return (
              <tr key={slot._id} className={slot._id === highlightId ? 'bg-indigo-50' : undefined}>
                <th scope="row" className="whitespace-nowrap">
                  {slotName(slot)}
                  {extra && <span className="block text-sm font-normal text-muted">{extra}</span>}
                </th>
                <td>
                  {slot.meetings.map((m) => (
                    <span key={m._id} className="block whitespace-nowrap">
                      <span className="tabular-nums">{DAY_SHORT[m.day] || m.day} {m.startTime}–{m.endTime}</span>
                      <span className="text-muted"> · {m.room}</span>
                    </span>
                  ))}
                </td>
                <td className="[overflow-wrap:anywhere]">{teacher || <span className="text-maroon">No instructor</span>}</td>
                <td className="record-number">{slot.assignedCount}</td>
                <td className="record-number">{slot.capacity}</td>
                <td className="record-number">{slot.remainingCapacity === 0 ? <span className="font-semibold text-maroon">Full</span> : slot.remainingCapacity}</td>
                {actions && <td className="whitespace-nowrap text-right">{actions(slot)}</td>}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
