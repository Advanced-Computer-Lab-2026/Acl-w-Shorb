import { useId, useState } from 'react';
import { Eye, EyeOff, LockKeyhole } from 'lucide-react';
import { AuthInput } from './AuthControls';

export default function PasswordInput({
  label, value, onChange, autoComplete = 'new-password', autoFocus = false, disabled = false,
  describedBy, invalid = false, id: suppliedId, placeholder = 'Enter your new password', ...inputProps
}) {
  const [show, setShow] = useState(false);
  const generatedId = useId();
  const id = suppliedId || generatedId;
  return (
    <AuthInput
      icon={LockKeyhole}
      id={id}
      label={label}
      type={show ? 'text' : 'password'}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      autoComplete={autoComplete}
      autoFocus={autoFocus}
      disabled={disabled}
      aria-describedby={describedBy}
      invalid={invalid}
      placeholder={placeholder}
      {...inputProps}
    >
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        aria-label={show ? 'Hide password' : 'Show password'}
        aria-pressed={show}
        aria-controls={id}
        className="mr-1 grid min-h-11 w-11 shrink-0 place-items-center rounded-[.6rem] text-auth-toggle transition-colors duration-[160ms] ease-[ease] hover:bg-auth-control-hover hover:text-auth-toggle-hover active:bg-auth-control-active"
      >
        {show ? <EyeOff size={19} aria-hidden="true" /> : <Eye size={19} aria-hidden="true" />}
      </button>
    </AuthInput>
  );
}
