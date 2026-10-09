// Reqs 28, 29: one course of a template. The coordinator picks a lecture, tutorial and lab for it.
// Lectures are shared by every study group; a tutorial or lab belongs to one template only, so the
// ones another template already uses are shown but cannot be picked.
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import Badge from '../ui/Badge';
import { inputClass, labelClass } from '../offerings/fieldStyles';
import { SLOT_TYPE_LABELS } from '../../constants/courseOfferings';
import { COMPONENTS, meetingsText } from './templateForm';

function optionText(section) {
  const seats = `${section.remainingCapacity} seat${section.remainingCapacity === 1 ? '' : 's'} left`;
  const taken = section.takenBy ? ` (used by ${section.takenBy.name})` : '';
  return `${section.label} · ${meetingsText(section)}${section.instructor ? ` · ${section.instructor}` : ''} · ${seats}${taken}`;
}

export default function CourseSectionsCard({
  item, value, clashIds, disabled, onChange,
}) {
  const { course, requiredComponents, sections } = item;
  const types = COMPONENTS.filter((t) => requiredComponents.includes(t) || sections[t]?.length);
  const missing = requiredComponents.filter((t) => !value[t]);

  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm" aria-label={course.code}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-bold tracking-wide text-indigo-600">{course.code}</p>
          <h3 className="font-semibold text-gray-900">{course.name}</h3>
          <p className="text-sm text-gray-500">{course.creditHours} credit hours</p>
        </div>
        {missing.length
          ? <Badge color="amber" icon={AlertTriangle}>{missing.map((t) => SLOT_TYPE_LABELS[t]).join(', ')} missing</Badge>
          : <Badge color="green" icon={CheckCircle2}>Complete</Badge>}
      </div>

      <div className="mt-4 space-y-4">
        {types.map((type) => {
          const options = sections[type] || [];
          const chosen = value[type];
          const clashing = chosen && clashIds.has(chosen);
          const id = `${course.id}-${type}`;
          return (
            <div key={type} className="space-y-1.5">
              <label htmlFor={id} className={labelClass}>{SLOT_TYPE_LABELS[type]}</label>
              <select
                id={id}
                value={chosen}
                disabled={disabled}
                onChange={(e) => onChange(type, e.target.value)}
                aria-invalid={Boolean(clashing)}
                className={inputClass(clashing)}
              >
                <option value="">{options.length ? `Choose a ${SLOT_TYPE_LABELS[type].toLowerCase()}` : `No ${SLOT_TYPE_LABELS[type].toLowerCase()} groups yet`}</option>
                {options.map((s) => (
                  <option key={s.id} value={s.id} disabled={Boolean(s.takenBy) && s.id !== chosen}>{optionText(s)}</option>
                ))}
              </select>
              {clashing && <p className="text-sm text-red-600">This clashes with another class in the template.</p>}
            </div>
          );
        })}
      </div>
    </section>
  );
}
