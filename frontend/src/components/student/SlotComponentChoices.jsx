import { meetingLabel, sectionLabel } from '../../utils/slotChanges';
import { COMPONENT_LABELS } from '../../constants/student';

export default function SlotComponentChoices({ sections, value, onChange, isPending }) {
  return (
    <fieldset className="space-y-1.5">
      <legend className="mb-2 text-sm font-semibold text-gray-700">Assigned component</legend>
      {!sections.length && <p className="text-sm text-gray-500">Choose a course to see its assigned components.</p>}
      {sections.map((section) => {
        const pending = isPending(section.type, section.meetingId);
        return (
          <label key={section.value} className={`flex min-h-11 items-start gap-2 rounded-lg border px-3 py-2 focus-within:ring-2 focus-within:ring-indigo-500 ${pending ? 'border-gray-200 bg-gray-50' : value === section.value ? 'border-indigo-500 bg-indigo-50' : 'cursor-pointer border-gray-200 hover:border-indigo-300'}`}>
            <input type="radio" name="slot-component" value={section.value} checked={value === section.value} disabled={pending} required onChange={() => onChange(section.value)} className="mt-0.5 h-4 w-4 shrink-0 accent-indigo-600" />
            <div className="min-w-0 text-xs leading-5">
              <div className="flex flex-wrap items-baseline gap-x-2">
                <span className="font-semibold text-gray-900">{COMPONENT_LABELS[section.type]}{section.number ? ` ${section.number}` : ''}</span>
                <span className="text-gray-500">{sectionLabel(section)}</span>
              </div>
              {section.meetings?.length ? section.meetings.map((meeting, index) => <p key={index} className="break-words text-gray-600">{meetingLabel(meeting)}</p>) : <p className="text-gray-600">Meeting details unavailable</p>}
              {pending && <span className="block font-medium text-amber-800">Request pending</span>}
            </div>
          </label>
        );
      })}
    </fieldset>
  );
}
