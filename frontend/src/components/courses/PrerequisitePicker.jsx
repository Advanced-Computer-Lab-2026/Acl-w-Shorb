// Searchable multi-select for prerequisites: chips for the chosen courses, and a search box that
// lists matching courses to add. Enter adds the first match. Display only: values come from useCourseForm().
import { useState } from 'react';
import { Search, X } from 'lucide-react';
import { TextField } from '../ui/FormFields';

export default function PrerequisitePicker({ selected, options, error, onAdd, onRemove, appearance }) {
  const portal = appearance === 'portal';
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const matches = !q || !options ? [] : options
    .filter((o) => !selected.includes(o.code) && (o.code.toLowerCase().includes(q) || o.name.toLowerCase().includes(q)))
    .slice(0, 8);
  const nameOf = (code) => options?.find((o) => o.code === code)?.name;

  const pick = (code) => {
    onAdd(code);
    setQuery('');
  };

  return (
    <fieldset className="space-y-3">
      <legend className={portal ? 'sr-only' : 'text-sm font-semibold text-gray-700'}>Prerequisites</legend>
      {selected.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {selected.map((code) => (
            <span key={code} title={nameOf(code)} className={portal ? 'inline-flex items-center gap-1 rounded-sm border border-rule px-2 py-1 text-sm text-ink' : 'inline-flex items-center gap-1 rounded-full bg-indigo-50 py-1 pl-3 pr-1 text-xs font-semibold text-indigo-700 ring-1 ring-inset ring-indigo-200'}>
              {code}
              <button type="button" onClick={() => onRemove(code)} aria-label={`Remove ${code}`} className="p-0.5 rounded-full hover:bg-indigo-100 transition-colors">
                <X className="w-3.5 h-3.5" />
              </button>
            </span>
          ))}
        </div>
      ) : !portal && <p className="text-sm text-gray-500">No prerequisites.</p>}

      <TextField
        appearance={appearance}
        label="Add a prerequisite"
        icon={Search}
        type="search"
        value={query}
        onChange={setQuery}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return;
          e.preventDefault(); // Enter picks a course instead of submitting the form
          if (matches[0]) pick(matches[0].code);
        }}
        disabled={!options}
        placeholder={options ? 'Search by code or name, e.g. CSEN 102' : 'Loading courses...'}
        error={error}
      />

      {q && (
        <ul className={portal ? 'max-h-64 overflow-y-auto divide-y divide-rule rounded-sm border border-rule bg-white' : 'max-h-64 overflow-y-auto rounded-xl border border-gray-200 bg-white divide-y divide-gray-100'}>
          {matches.length ? matches.map((o) => (
            <li key={o.code}>
              <button
                type="button"
                onClick={() => pick(o.code)}
                className={portal ? 'min-h-11 w-full px-3 py-2 text-left text-sm hover:bg-indigo-50 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-indigo-600' : 'w-full px-4 py-2.5 text-left text-sm hover:bg-indigo-50 focus:bg-indigo-50 focus:outline-none transition-colors'}
              >
                <span className={portal ? 'text-ink' : 'font-semibold text-gray-900'}>{o.code}</span>
                <span className={portal ? 'ml-2 text-muted' : 'ml-2 text-gray-500'}>{o.name}</span>
              </button>
            </li>
          )) : <li className="px-4 py-2.5 text-sm text-gray-500">No matching courses</li>}
        </ul>
      )}
    </fieldset>
  );
}
