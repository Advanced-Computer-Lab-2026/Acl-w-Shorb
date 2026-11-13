import { meetingLabel, sectionLabel } from '../../utils/slotChanges';

export default function AssignedSlot({ slot }) {
  if (!slot) return <p className="text-gray-600">Slot details unavailable</p>;
  return (
    <div className="space-y-1">
      <p className="font-medium text-gray-900">{sectionLabel(slot)}</p>
      {slot.meetings?.length ? slot.meetings.map((meeting, index) => (
        <p key={index} className="text-gray-600">{meetingLabel(meeting)}</p>
      )) : <p className="text-gray-600">Meeting details unavailable</p>}
    </div>
  );
}
