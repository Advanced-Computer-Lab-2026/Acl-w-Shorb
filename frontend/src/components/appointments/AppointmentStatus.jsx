// An appointment's or office-hour slot's status: a dot and the word, like StatusText in the request lists.
// Navy = waiting on someone, green = done, maroon = did not happen, grey = draft or cancelled. The word carries the meaning.
import { APPOINTMENT_STATUS_LABELS, SLOT_STATUS_LABELS } from '../../constants/appointments';

const TONES = {
  booked: 'bg-indigo-600',
  checked_in: 'bg-indigo-600',
  serving: 'bg-indigo-600',
  completed: 'bg-emerald-700',
  no_show: 'bg-maroon',
  cancelled: 'bg-gray-400',
  draft: 'bg-gray-400',
  published: 'bg-emerald-700',
};

export default function AppointmentStatus({ status, kind = 'appointment' }) {
  const labels = kind === 'slot' ? SLOT_STATUS_LABELS : APPOINTMENT_STATUS_LABELS;
  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap text-ink">
      <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${TONES[status] || 'bg-gray-400'}`} />
      {labels[status] || status || 'Unknown'}
    </span>
  );
}
