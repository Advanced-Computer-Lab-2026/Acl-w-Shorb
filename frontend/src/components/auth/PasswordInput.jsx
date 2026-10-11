import { useId, useState } from 'react';
import { Eye, EyeOff, LockKeyhole } from 'lucide-react';

export default function PasswordInput({
  label, value, onChange, autoComplete = 'new-password', autoFocus = false, disabled = false,
  describedBy, invalid = false,
}) {
  const [show, setShow] = useState(false);
  const id = useId();
  return (
    <div className="login-field">
      <label htmlFor={id}>{label}</label>
      <div className={`login-input-wrap${invalid ? ' login-input-invalid' : ''}`}>
        <LockKeyhole size={18} strokeWidth={1.7} aria-hidden="true" />
        <input id={id} type={show ? 'text' : 'password'} value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} autoFocus={autoFocus} disabled={disabled} aria-describedby={describedBy} aria-invalid={invalid} placeholder="Enter your new password" />
        <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show} aria-controls={id} className="login-password-toggle">
          {show ? <EyeOff size={19} aria-hidden="true" /> : <Eye size={19} aria-hidden="true" />}
        </button>
      </div>
    </div>
  );
}
