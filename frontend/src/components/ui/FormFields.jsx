// Labelled form fields styled like the login page inputs.
// Like PasswordInput, onChange receives the new value, not the event.
import { useId } from 'react';
import { ChevronDown } from 'lucide-react';
import { controlClass, fieldLabelClass } from './oxford';
import './FormFields.css';

function fieldClasses(error, hasIcon, appearance) {
  const padding = hasIcon ? 'pl-10' : 'pl-3';
  if (appearance === 'filter') return `filter-field__control ${padding}`;
  if (appearance === 'portal') return `${controlClass(Boolean(error))} ${hasIcon ? 'pl-10' : ''}`;

  return `block w-full ${padding} py-3 bg-white border rounded-xl text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:border-transparent transition-all disabled:bg-gray-100 ${
    error ? 'border-red-300 focus:ring-red-500' : 'border-gray-200 focus:ring-indigo-500'
  }`;
}

// Label + field + error/hint text underneath. The message is linked to the field for screen readers.
function Field({ label, icon: Icon, error, hint, appearance, children }) {
  const id = useId();
  const messageId = `${id}-message`;
  const message = error || hint;

  return (
    <div className={appearance === 'filter' ? 'filter-field' : appearance === 'portal' ? 'space-y-1' : 'space-y-2'}>
      <label htmlFor={id} className={appearance === 'portal' ? fieldLabelClass : 'text-sm font-semibold text-gray-700 block'}>{label}</label>
      <div className="relative group">
        {Icon && (
          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-400 group-focus-within:text-indigo-600 transition-colors">
            <Icon aria-hidden="true" className="w-5 h-5" />
          </div>
        )}
        {children({ id, 'aria-invalid': Boolean(error), 'aria-describedby': message ? messageId : undefined })}
      </div>
      {message && <p id={messageId} className={`text-sm ${appearance === 'portal' ? (error ? 'text-maroon' : 'text-muted') : (error ? 'text-red-600' : 'text-gray-500')}`}>{message}</p>}
    </div>
  );
}

export function TextField({ label, icon, error, hint, appearance, onChange, ...rest }) {
  const inputClass = fieldClasses(error, icon, appearance);

  return (
    <Field label={label} icon={icon} error={error} hint={hint} appearance={appearance}>
      {(a11y) => (
        <input {...a11y} {...rest} onChange={(e) => onChange(e.target.value)} className={`${inputClass} pr-3`} />
      )}
    </Field>
  );
}

// Multi-line text, e.g. an explanation or a response note.
export function TextAreaField({ label, error, hint, appearance, onChange, rows = 4, ...rest }) {
  return (
    <Field label={label} error={error} hint={hint} appearance={appearance}>
      {(a11y) => (
        <textarea {...a11y} {...rest} rows={rows} onChange={(e) => onChange(e.target.value)} className={`${fieldClasses(error, false, appearance)} pr-3 resize-y${appearance === 'portal' ? ' py-2' : ''}`} />
      )}
    </Field>
  );
}

// options: [{ value, label }]. placeholder adds an empty first option, e.g. "All types".
export function SelectField({ label, icon, error, hint, appearance, onChange, options, placeholder, ...rest }) {
  const inputClass = fieldClasses(error, icon, appearance);

  return (
    <Field label={label} icon={icon} error={error} hint={hint} appearance={appearance}>
      {(a11y) => (
        <>
          <select {...a11y} {...rest} onChange={(e) => onChange(e.target.value)} className={`${inputClass} pr-10 appearance-none`}>
            {placeholder !== undefined && <option value="">{placeholder}</option>}
            {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          <ChevronDown aria-hidden="true" className="absolute right-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400 pointer-events-none" />
        </>
      )}
    </Field>
  );
}
