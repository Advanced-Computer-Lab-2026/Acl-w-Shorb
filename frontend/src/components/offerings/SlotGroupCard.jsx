// Req 23: every lecture, tutorial or lab group of an offering, one card per type, with its day, times,
// room, maximum capacity, assigned-student count and remaining capacity. Edit (Req 25) and delete (Req 26).
import {
  Presentation, Users, FlaskConical, Plus, Pencil, Trash2, MapPin, AlertTriangle,
} from 'lucide-react';
import Button from '../ui/Button';
import Badge from '../ui/Badge';
import CapacityBar from './CapacityBar';
import {
  SLOT_TYPE_LABELS, SLOT_TYPE_PLURALS, DAY_SHORT, requiredMeetings, slotName, hoursText, studyGroupName, labelHidesNumber,
} from '../../constants/courseOfferings';
import { iconButtonClass } from './fieldStyles';

const TYPE_ICONS = { lecture: Presentation, tutorial: Users, lab: FlaskConical };

export default function SlotGroupCard({
  type, offering, slots, readOnly, onAdd, onEdit, onDelete,
}) {
  const Icon = TYPE_ICONS[type];
  const hours = offering.course?.contactHours?.[type] || 0;
  const meetings = requiredMeetings(offering.course, type);
  const missing = offering.missingComponents.includes(type);
  // Older lecture groups without their own instructor are taught by the offering's only doctor (see backend effectiveInstructor).
  const doctors = offering.instructors.filter((i) => i.kind === 'doctor');
  const singleLecturer = type === 'lecture' && doctors.length === 1 ? doctors[0].fullName : null;

  return (
    <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm" aria-labelledby={`slots-${type}`}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 px-5 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50">
            <Icon className="h-5 w-5 text-indigo-600" />
          </div>
          <div>
            <h2 id={`slots-${type}`} className="flex items-center gap-2 font-semibold text-gray-900">
              {SLOT_TYPE_PLURALS[type]}
              <span className="text-sm font-normal text-gray-500">({slots.length})</span>
            </h2>
            <p className="text-sm text-gray-500">
              {hours
                ? `${hoursText(hours)} a week, ${meetings} meeting${meetings === 1 ? '' : 's'} per group`
                : `${offering.courseCode} has no ${type} hours`}
            </p>
          </div>
        </div>
        {!readOnly && hours > 0 && (
          <Button variant="secondary" icon={Plus} onClick={() => onAdd(type)}>
            Add {SLOT_TYPE_LABELS[type].toLowerCase()}
          </Button>
        )}
      </div>

      {slots.length === 0 ? (
        <div className={`flex items-center gap-3 px-5 py-6 text-sm ${missing ? 'bg-amber-50/60 text-amber-800' : 'text-gray-500'}`}>
          {missing && <AlertTriangle className="h-4 w-4 shrink-0" />}
          {missing
            ? `No ${type} group yet. ${offering.courseCode} needs at least one before it can be published.`
            : `No ${type} groups.`}
        </div>
      ) : (
        <div className="relative overflow-x-auto">
          {/* Fixed column widths so the lecture, tutorial and lab tables line up. */}
          <table className="w-[64rem] min-w-full table-fixed divide-y divide-gray-100 text-sm">
            <colgroup>
              <col className="w-36" />
              <col />
              <col className="w-56" />
              <col className="w-32" />
              <col className="w-52" />
              {!readOnly && <col className="w-28" />}
            </colgroup>
            <thead className="whitespace-nowrap bg-gray-50 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
              <tr>
                <th scope="col" className="px-5 py-3">Slot</th>
                <th scope="col" className="px-5 py-3">Day, time and room</th>
                <th scope="col" className="px-5 py-3">Instructor</th>
                <th scope="col" className="px-5 py-3 text-right">Max capacity</th>
                <th scope="col" className="px-5 py-3">Assigned / remaining</th>
                {!readOnly && <th scope="col" className="px-5 py-3"><span className="sr-only">Actions</span></th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {slots.map((slot) => (
                <tr key={slot._id} className="align-top transition-colors hover:bg-gray-50/70">
                  <td className="px-5 py-4 [overflow-wrap:anywhere]">
                    <p className="font-semibold text-gray-900">{slotName(slot)}</p>
                    {labelHidesNumber(slot) && <p className="text-xs text-gray-500">Number {slot.groupNumber}</p>}
                    {/* Reqs 28-30: which study group's template can use this slot. */}
                    <p className="mt-1">
                      {studyGroupName(slot)
                        ? <Badge color="indigo">{studyGroupName(slot)}</Badge>
                        : <Badge color="gray">No study group</Badge>}
                    </p>
                  </td>
                  <td className="px-5 py-4">
                    <ul className="space-y-1.5">
                      {slot.meetings.map((m) => (
                        <li key={m._id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
                          <span className="whitespace-nowrap font-medium tabular-nums text-gray-900">
                            {DAY_SHORT[m.day] || m.day} {m.startTime}–{m.endTime}
                          </span>
                          <span className="inline-flex min-w-0 items-center gap-1 text-gray-500 [overflow-wrap:anywhere]">
                            <MapPin className="h-3.5 w-3.5" />
                            {m.room}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </td>
                  <td className="px-5 py-4 text-gray-700 [overflow-wrap:anywhere]">
                    {slot.instructor?.fullName || (singleLecturer
                      ? <span className="text-gray-500">{singleLecturer} <Badge>Offering</Badge></span>
                      : <span className="text-gray-400">Not set</span>)}
                  </td>
                  <td className="whitespace-nowrap px-5 py-4 text-right font-medium tabular-nums text-gray-900">{slot.capacity}</td>
                  <td className="px-5 py-4">
                    <CapacityBar assigned={slot.assignedCount} capacity={slot.capacity} remaining={slot.remainingCapacity} />
                  </td>
                  {!readOnly && (
                    <td className="whitespace-nowrap px-5 py-3 text-right">
                      <button type="button" onClick={() => onEdit(slot)} aria-label={`Edit ${slotName(slot)}`} title="Edit" className={iconButtonClass()}>
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDelete(slot)}
                        aria-label={`Delete ${slotName(slot)}`}
                        title={slot.assignedCount ? 'Students are assigned to this group' : 'Delete'}
                        className={iconButtonClass('red')}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
