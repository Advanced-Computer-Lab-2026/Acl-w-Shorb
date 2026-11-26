// Req 22, 23: the lecture, tutorial or lab groups of one type: group, time (day and times), location (room), instructor,
// and the seats as remaining / maximum capacity (remaining is system-calculated).
// Groups tagged with a study group (Reqs 28-30) are listed under that study group's heading, in the order the API
// returns them, so "CS 5 · Group 1" is read once instead of on every row.
// Used read-only on the offering page and the review step, and with row actions on the setup step.
import { DAY_SHORT, slotName, studyGroupName, labelHidesNumber } from '../../constants/courseOfferings';
import '../ui/RecordTable.css';
import './OfferingRecord.css';

/** [{ key, title, slots }] by study group, in first-seen order; untagged groups come last. */
function byStudyGroup(slots) {
  const parts = new Map();
  slots.forEach((slot) => {
    const key = studyGroupName(slot) || '';
    if (!parts.has(key)) parts.set(key, []);
    parts.get(key).push(slot);
  });
  return [...parts.entries()]
    .sort(([a], [b]) => Number(a === '') - Number(b === ''))
    .map(([key, list]) => ({ key, title: key || 'No study group', slots: list }));
}

function SeatsLeft({ slot }) {
  const full = slot.remainingCapacity === 0;
  return (
    <>
      <span aria-hidden="true" className={full ? 'font-semibold text-maroon' : undefined}>
        {full ? 'Full' : slot.remainingCapacity}
        <span className="font-normal text-muted"> / {slot.capacity}</span>
      </span>
      <span className="sr-only">{full ? 'Full, ' : `${slot.remainingCapacity} of `}{slot.capacity} seats left</span>
    </>
  );
}

export default function ClassTable({
  caption, slots, offering, actions, highlightId,
}) {
  // Older lecture groups without their own instructor are taught by the offering's only doctor (backend effectiveInstructor).
  const doctors = offering.instructors.filter((i) => i.kind === 'doctor');
  const teacherOf = (slot) => slot.instructor?.fullName
    || (slot.type === 'lecture' && doctors.length === 1 ? `${doctors[0].fullName} (offering)` : null);

  const parts = byStudyGroup(slots);
  // Headings only help when a study group has several groups; with one each, the tag goes under the name.
  const showHeadings = parts.some((p) => p.slots.length > 1) && (parts.length > 1 || parts[0]?.key !== '');
  const columns = actions ? 6 : 5;

  return (
    <div className="record-table-surface class-table relative overflow-x-auto" role="region" aria-label={caption} tabIndex={0}>
      <table className="record-table min-w-[34rem] [&_th]:text-left">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            <th scope="col" className="w-40">Group</th>
            <th scope="col">Time</th>
            <th scope="col">Location</th>
            <th scope="col">Instructor</th>
            <th scope="col" className="w-32 !pr-8 !text-right">Seats left</th>
            {actions && <th scope="col" className="w-px"><span className="sr-only">Actions</span></th>}
          </tr>
        </thead>
        {parts.map((part) => (
          <tbody key={part.key}>
            {showHeadings && (
              <tr>
                <th scope="colgroup" colSpan={columns} className="!pb-1 !pt-4 text-sm !font-semibold text-muted">
                  {part.title}
                </th>
              </tr>
            )}
            {part.slots.map((slot) => {
              const teacher = teacherOf(slot);
              const extra = [labelHidesNumber(slot) && `No. ${slot.groupNumber}`, !showHeadings && studyGroupName(slot)].filter(Boolean).join(' · ');
              return (
                <tr key={slot._id} className={slot._id === highlightId ? 'bg-indigo-50' : undefined}>
                  <th scope="row" className="whitespace-nowrap">
                    {slotName(slot)}
                    {extra && <span className="block text-sm font-normal text-muted">{extra}</span>}
                  </th>
                  {/* One line per meeting in both columns, so a meeting's time and room stay side by side. */}
                  <td>
                    {slot.meetings.map((m) => (
                      <span key={m._id} className="block whitespace-nowrap tabular-nums">{DAY_SHORT[m.day] || m.day} {m.startTime}–{m.endTime}</span>
                    ))}
                  </td>
                  <td>
                    {slot.meetings.map((m) => <span key={m._id} className="block whitespace-nowrap">{m.room}</span>)}
                  </td>
                  <td className="[overflow-wrap:anywhere]">{teacher || <span className="text-maroon">No instructor</span>}</td>
                  <td className="whitespace-nowrap !pr-8 text-right tabular-nums"><SeatsLeft slot={slot} /></td>
                  {actions && <td className="whitespace-nowrap !py-1 text-right">{actions(slot)}</td>}
                </tr>
              );
            })}
          </tbody>
        ))}
      </table>
    </div>
  );
}
