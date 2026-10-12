import { useId } from 'react';
import { ArrowRight, CircleAlert, Loader2 } from 'lucide-react';

// Native input props (including ref) preserve each form's validation and loading behavior.
export function AuthInput({ label, icon: Icon, id: suppliedId, invalid = false, children, ...inputProps }) {
  const generatedId = useId();
  const id = suppliedId || generatedId;
  return (
    <div>
      <label htmlFor={id} className="mb-2 block text-auth-label font-semibold">{label}</label>
      <div className={`auth-input flex min-h-[3.35rem] items-center rounded-auth-control border bg-auth-input text-auth-icon focus-within:text-auth-blue ${invalid ? 'auth-input-invalid border-auth-invalid' : 'border-auth-border'}`}>
        <Icon size={18} strokeWidth={1.7} aria-hidden="true" className="ml-4 shrink-0" />
        <input
          id={id}
          aria-invalid={invalid}
          className="min-w-0 w-full self-stretch rounded-[inherit] border-0 bg-transparent px-3 py-[.85rem] text-base leading-normal text-auth-ink outline-none placeholder:text-sm placeholder:text-auth-placeholder"
          {...inputProps}
        />
        {children}
      </div>
    </div>
  );
}

export function AuthSubmitButton({ loading = false, loadingText, statusText = loadingText, children, className = '', type = 'submit', ...props }) {
  return (
    <>
      <button
        type={type}
        disabled={loading}
        className={`auth-submit flex min-h-[3.25rem] items-center justify-center gap-[.7rem] rounded-auth-control bg-auth-blue px-4 py-3.5 text-auth-body font-semibold text-white enabled:hover:bg-auth-blue-hover disabled:cursor-wait disabled:bg-auth-disabled ${className}`}
        {...props}
      >
        {loading ? (
          <><Loader2 size={19} className="auth-spinner" aria-hidden="true" /><span>{loadingText}</span></>
        ) : (
          <><span>{children}</span><ArrowRight size={18} aria-hidden="true" /></>
        )}
      </button>
      <span className="sr-only" role="status">{loading ? statusText : ''}</span>
    </>
  );
}

export function AuthError({ message, className = '' }) {
  if (!message) return null;
  return (
    <div role="alert" className={`flex items-start gap-[.65rem] rounded-xl border border-auth-error-border bg-auth-error-surface p-[.85rem] text-auth-label leading-[1.6] text-auth-error [overflow-wrap:anywhere] ${className}`}>
      <CircleAlert size={18} aria-hidden="true" className="mt-[.1rem] shrink-0" />
      <p>{message}</p>
    </div>
  );
}

export function AuthTextButton({ children, className = '', ...props }) {
  return (
    <button
      type="button"
      className={`inline-flex min-h-11 items-center justify-center gap-[.35rem] text-auth-label font-medium text-auth-blue transition-colors duration-[160ms] ease-[ease] enabled:hover:text-auth-link-hover enabled:hover:underline enabled:hover:underline-offset-4 enabled:active:bg-auth-control-hover disabled:cursor-not-allowed disabled:text-auth-muted-base ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}
