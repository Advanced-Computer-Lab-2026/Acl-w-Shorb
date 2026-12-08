// B2: up to N recommended courses for a topic: chips for the chosen courses and a search box that lists matching
// catalogue courses (Enter adds the first match). Same look as the course form's prerequisite picker.
import { useState } from 'react';
import { Search, X } from 'lucide-react';
import { TextField } from '../ui/FormFields';

export default function RecommendedCoursesPicker({ selected, options, max, error, disabled, onChange }) {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const full = selected.length >= max;
  const matches = !q || !options ? [] : options
    .filter((o) => !selected.includes(o.id) && (o.code.toLowerCase().includes(q) || o.name.toLowerCase().includes(q)))
    .slice(0, 8);
  const courseOf = (id) => options?.find((o) => o.id === id);
  const pick = (id) => { onChange([...selected, id]); setQuery(''); };

  return (
    <fieldset className="space-y-3" disabled={disabled}>
      <legend className="block text-sm font-semibold text-ink">
        Recommended courses <span className="font-normal text-muted">(optional, up to {max})</span>
      </legend>
      {selected.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label="Chosen courses">
          {selected.map((id) => {
            const course = courseOf(id);
            return (
              <li key={id} className="inline-flex items-center gap-1 rounded-sm border border-rule px-2 py-1 text-sm text-ink" title={course?.name}>
                {course ? `${course.code} ${course.name}` : 'Unknown course'}
                {!disabled && (
                  <button type="button" onClick={() => onChange(selected.filter((x) => x !== id))} aria-label={`Remove ${course?.code || 'course'}`} className="rounded-sm p-0.5 hover:bg-indigo-50">
                    <X aria-hidden="true" className="h-3.5 w-3.5" />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {!disabled && (
        <>
          <TextField
            appearance="portal"
            label={full ? `Maximum of ${max} courses reached` : 'Add a course'}
            icon={Search}
            type="search"
            value={query}
            onChange={setQuery}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              e.preventDefault(); // Enter adds a course instead of submitting the form
              if (matches[0] && !full) pick(matches[0].id);
            }}
            disabled={!options || full}
            placeholder={options ? 'Search by code or name, e.g. CSEN 905' : 'Loading courses…'}
            error={error}
          />
          {q && !full && (
            <ul className="max-h-64 divide-y divide-rule overflow-y-auto rounded-sm border border-rule bg-white">
              {matches.length ? matches.map((o) => (
                <li key={o.id}>
                  <button type="button" onClick={() => pick(o.id)} className="min-h-11 w-full px-3 py-2 text-left text-sm hover:bg-indigo-50 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-indigo-600">
                    <span className="text-ink">{o.code}</span><span className="ml-2 text-muted">{o.name}</span>
                  </button>
                </li>
              )) : <li className="px-3 py-2 text-sm text-muted">No matching courses</li>}
            </ul>
          )}
        </>
      )}
      {disabled && error && <p className="text-sm text-maroon">{error}</p>}
    </fieldset>
  );
}
