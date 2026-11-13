import AssignedSlot from './AssignedSlot';
import { COMPONENT_LABELS } from '../../constants/student';

export default function SlotComponentChoices({ sections, value, onChange, isPending }) {
  return (
    <fieldset className="space-y-3">
      <legend className="mb-3 text-sm font-semibold text-gray-700">Assigned component</legend>
      {!sections.length && <p className="text-sm text-gray-500">Choose a course to see its assigned components.</p>}
      {sections.map((section) => {
        const pending = isPending(section.type);
        return (
          <label key={section.value} className={`flex items-start gap-3 rounded-xl border p-4 focus-within:ring-2 focus-within:ring-indigo-500 ${pending ? 'border-gray-200 bg-gray-50' : value === section.value ? 'border-indigo-500 bg-indigo-50' : 'cursor-pointer border-gray-200 hover:border-indigo-300'}`}>
            <input type="radio" name="slot-component" value={section.value} checked={value === section.value} disabled={pending} required onChange={() => onChange(section.value)} className="mt-1 h-4 w-4 shrink-0 accent-indigo-600" />
            <div className="min-w-0 space-y-1 text-sm">
              <span className="block font-semibold text-gray-900">{COMPONENT_LABELS[section.type]}{section.number ? ` ${section.number}` : ''}</span>
              <AssignedSlot slot={section} />
              {pending && <span className="block font-medium text-amber-800">Request pending. View it in Pending requests.</span>}
            </div>
          </label>
        );
      })}
    </fieldset>
  );
}
