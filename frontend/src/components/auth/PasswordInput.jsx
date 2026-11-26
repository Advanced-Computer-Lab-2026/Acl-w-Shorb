// Password field with a show/hide eye button, styled like the login page.
import { useId, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

export default function PasswordInput({
  label, value, onChange, id: inputId, name, required, placeholder, autoComplete = 'new-password', autoFocus = false, disabled = false,
}) {
  const [show, setShow] = useState(false);
  const generatedId = useId();
  const id = inputId || generatedId;

  return (
    <div className="space-y-2">
      <label htmlFor={id} className="text-sm font-semibold text-gray-700 block">{label}</label>
      <div className="relative group">
        <input
          id={id}
          name={name}
          required={required}
          type={show ? 'text' : 'password'}
          value={value}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
          autoComplete={autoComplete}
          autoFocus={autoFocus}
          disabled={disabled}
          className="auth-password"
        />
        <button
          type="button"
          onClick={() => setShow((s) => !s)}
          aria-label={show ? 'Hide password' : 'Show password'}
          className="absolute inset-y-0 right-0 pr-3 flex items-center text-gray-400 hover:text-gray-600 transition-colors"
        >
          {show ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
        </button>
      </div>
    </div>
  );
}
