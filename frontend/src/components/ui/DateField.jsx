// A date typed as DD/MM/YYYY (the way dates are written at GUC), instead of the browser's mm/dd/yyyy picker.
// `value` and `onChange` use the ISO form YYYY-MM-DD, so the API and the URL keep the same format as before.
// Slashes are added while typing; the value is only sent once the date is complete and real (31/02 is rejected).
import { useId, useState } from 'react';
import { controlClass, fieldLabelClass } from './oxford';

const toDisplay = (iso) => (/^\d{4}-\d{2}-\d{2}$/.test(iso || '') ? iso.split('-').reverse().join('/') : '');

function toIso(text) {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text);
  if (!match) return null;
  const [, day, month, year] = match;
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  const real = date.getUTCFullYear() === Number(year) && date.getUTCMonth() === Number(month) - 1 && date.getUTCDate() === Number(day);
  return real ? `${year}-${month}-${day}` : null;
}

// Keeps only digits and puts the slashes in: "0110" -> "01/10".
function withSlashes(raw) {
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  return [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4)].filter(Boolean).join('/');
}

// invalid: mark the field red without a message of its own (e.g. a from/to range error shown once below both fields).
export default function DateField({ label, value: rawValue, onChange, error: outsideError, invalid = false }) {
  const id = useId();
  const value = rawValue || '';
  const [draft, setDraft] = useState({ text: toDisplay(value), from: value });
  const [touched, setTouched] = useState(false);
  // `from` is the value the text was typed against. When the value changes: if it is the date just typed, only
  // remember it; otherwise it was changed outside this field (e.g. "Clear filters"), so show the new value.
  if (draft.from !== value) {
    setDraft(toIso(draft.text) === value ? { ...draft, from: value } : { text: toDisplay(value), from: value });
  }

  const incomplete = draft.text && !toIso(draft.text);
  const error = outsideError || (touched && incomplete ? 'Enter a real date as DD/MM/YYYY.' : '');

  const change = (text) => {
    const next = withSlashes(text);
    const iso = toIso(next);
    // A half-typed date keeps the last complete value until it is finished.
    setDraft({ text: next, from: value });
    setTouched(false);
    if (iso) onChange(iso);
    else if (!next) onChange('');
  };

  return (
    <div className="min-w-0">
      <label htmlFor={id} className={fieldLabelClass}>{label}</label>
      <input
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        placeholder="DD/MM/YYYY"
        maxLength={10}
        value={draft.text}
        onChange={(event) => change(event.target.value)}
        onBlur={() => setTouched(true)}
        aria-invalid={Boolean(error) || invalid}
        aria-describedby={error ? `${id}-error` : undefined}
        className={`${controlClass(Boolean(error) || invalid)} mt-1.5 tabular-nums`}
      />
      {/* The format is the placeholder, so only an error needs a line under the field. */}
      {error && <p id={`${id}-error`} className="mt-1 text-xs font-semibold text-maroon">{error}</p>}
    </div>
  );
}
