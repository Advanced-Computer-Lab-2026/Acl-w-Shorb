// Labelled form fields styled like the login page inputs.
// Like PasswordInput, onChange receives the new value, not the event.
import { useId } from 'react';
import { ChevronDown } from 'lucide-react';

const fieldClasses = (error, hasIcon) => `block w-full ${hasIcon ? 'pl-10' : 'pl-3'} py-3 bg-white border rounded-xl text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:border-transparent transition-all disabled:bg-gray-100 ${
  error ? 'border-red-300 focus:ring-red-500' : 'border-gray-200 focus:ring-indigo-500'
}`;

// Label + field + error/hint text underneath. The message is linked to the field for screen readers.
function Field({ label, icon: Icon, error, hint, children }) {
  const id = useId();
  const messageId = `${id}-message`;
  const message = error || hint;

  return (
    <div className="space-y-2">
      <label htmlFor={id} className="text-sm font-semibold text-gray-700 block">{label}</label>
      <div className="relative group">
        {Icon && (
          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-400 group-focus-within:text-indigo-600 transition-colors">
            <Icon className="w-5 h-5" />
          </div>
        )}
        {children({ id, 'aria-invalid': Boolean(error), 'aria-describedby': message ? messageId : undefined })}
      </div>
      {message && <p id={messageId} className={`text-sm ${error ? 'text-red-600' : 'text-gray-500'}`}>{message}</p>}
    </div>
  );
}

export function TextField({ label, icon, error, hint, onChange, ...rest }) {
  return (
    <Field label={label} icon={icon} error={error} hint={hint}>
      {(a11y) => (
        <input {...a11y} {...rest} onChange={(e) => onChange(e.target.value)} className={`${fieldClasses(error, icon)} pr-3`} />
      )}
    </Field>
  );
}

// Multi-line text, e.g. an explanation or a response note.
export function TextAreaField({ label, error, hint, onChange, rows = 4, ...rest }) {
  return (
    <Field label={label} error={error} hint={hint}>
      {(a11y) => (
        <textarea {...a11y} {...rest} rows={rows} onChange={(e) => onChange(e.target.value)} className={`${fieldClasses(error, false)} pr-3 resize-y`} />
      )}
    </Field>
  );
}

// options: [{ value, label }]. placeholder adds an empty first option, e.g. "All types".
export function SelectField({ label, icon, error, hint, onChange, options, placeholder, ...rest }) {
  return (
    <Field label={label} icon={icon} error={error} hint={hint}>
      {(a11y) => (
        <>
          <select {...a11y} {...rest} onChange={(e) => onChange(e.target.value)} className={`${fieldClasses(error, icon)} pr-10 appearance-none`}>
            {placeholder !== undefined && <option value="">{placeholder}</option>}
            {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400 pointer-events-none" />
        </>
      )}
    </Field>
  );
}
