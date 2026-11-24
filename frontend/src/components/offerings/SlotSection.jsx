// Req 23: the lecture, tutorial or lab groups of an offering: day, times, room, instructor, maximum
// capacity, assigned students and remaining capacity. Add (Req 22), duplicate, edit (Req 25), delete (Req 26).
import {
  Plus, Pencil, Trash2, CopyPlus,
} from 'lucide-react';
import CapacityBar from './CapacityBar';
import {
  SLOT_TYPE_LABELS, SLOT_TYPE_PLURALS, DAY_SHORT, requiredMeetings, slotName, hoursText, studyGroupName, labelHidesNumber,
} from '../../constants/courseOfferings';
import { iconButtonClass, linkButtonClass } from './fieldStyles';

function SlotRow({
  slot, offering, readOnly, onEdit, onDuplicate, onDelete,
}) {
  // Older lecture groups without their own instructor are taught by the offering's only doctor (see backend effectiveInstructor).
  const doctors = offering.instructors.filter((i) => i.kind === 'doctor');
  const teacher = slot.instructor?.fullName
    || (slot.type === 'lecture' && doctors.length === 1 ? `${doctors[0].fullName} (offering)` : null);

  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-4 py-3 md:grid-cols-[9rem_minmax(0,1.3fr)_minmax(0,1fr)_9rem_auto]">
      <div className="min-w-0">
        <p className="font-semibold text-gray-950 [overflow-wrap:anywhere]">{slotName(slot)}</p>
        {(labelHidesNumber(slot) || studyGroupName(slot)) && (
          <p className="text-xs text-gray-500">
            {[labelHidesNumber(slot) && `No. ${slot.groupNumber}`, studyGroupName(slot)].filter(Boolean).join(' · ')}
          </p>
        )}
      </div>
      <ul className="col-span-2 row-start-2 space-y-0.5 text-sm md:col-span-1 md:row-start-auto">
        {slot.meetings.map((m) => (
          <li key={m._id} className="tabular-nums">
            <span className="font-medium text-gray-900">{DAY_SHORT[m.day] || m.day} {m.startTime}–{m.endTime}</span>
            <span className="text-gray-500 [overflow-wrap:anywhere]"> · {m.room}</span>
          </li>
        ))}
      </ul>
      <p className="col-span-2 row-start-3 text-sm text-gray-700 [overflow-wrap:anywhere] md:col-span-1 md:row-start-auto">
        {teacher || <span className="text-amber-700">No instructor</span>}
      </p>
      <div className="col-span-2 row-start-4 md:col-span-1 md:row-start-auto">
        <CapacityBar assigned={slot.assignedCount} capacity={slot.capacity} remaining={slot.remainingCapacity} />
      </div>
      {!readOnly ? (
        <div className="col-start-2 row-start-1 flex justify-end md:col-start-auto md:row-start-auto">
          <button type="button" onClick={() => onDuplicate(slot)} aria-label={`Duplicate ${slotName(slot)}`} title="Duplicate" className={iconButtonClass()}>
            <CopyPlus className="h-4 w-4" />
          </button>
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
        </div>
      ) : <span className="hidden md:block" />}
    </li>
  );
}

export default function SlotSection({
  type, offering, slots, readOnly, onAdd, onEdit, onDuplicate, onDelete,
}) {
  const hours = offering.course?.contactHours?.[type] || 0;
  const meetings = requiredMeetings(offering.course, type);
  const missing = offering.missingComponents.includes(type);
  const label = SLOT_TYPE_LABELS[type].toLowerCase();

  return (
    <section aria-labelledby={`slots-${type}`}>
      <div className="mb-2 flex items-end justify-between gap-3">
        <div>
          <h2 id={`slots-${type}`} className="text-lg font-bold text-gray-950">
            {SLOT_TYPE_PLURALS[type]}
            {slots.length > 0 && <span className="ml-2 text-sm font-medium text-gray-400 tabular-nums">{slots.length}</span>}
          </h2>
          {hours > 0 && (
            <p className="text-sm text-gray-500">{hoursText(hours)} a week · {meetings} meeting{meetings === 1 ? '' : 's'} each</p>
          )}
        </div>
        {!readOnly && hours > 0 && slots.length > 0 && (
          <button type="button" onClick={() => onAdd(type)} className={linkButtonClass}>
            <Plus className="h-4 w-4" /> Add {label}
          </button>
        )}
      </div>

      {slots.length === 0 ? (
        <div className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed px-4 py-4 ${missing ? 'border-amber-300 bg-amber-50/50' : 'border-gray-200'}`}>
          <p className={`text-sm ${missing ? 'text-amber-800' : 'text-gray-500'}`}>
            No {label}s yet.{missing && <span className="sr-only"> Needed before publishing.</span>}
          </p>
          {!readOnly && hours > 0 && (
            <button
              type="button"
              onClick={() => onAdd(type)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
            >
              <Plus className="h-4 w-4" /> Add {label}
            </button>
          )}
        </div>
      ) : (
        <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200 bg-white">
          {slots.map((slot) => (
            <SlotRow
              key={slot._id}
              slot={slot}
              offering={offering}
              readOnly={readOnly}
              onEdit={onEdit}
              onDuplicate={onDuplicate}
              onDelete={onDelete}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
