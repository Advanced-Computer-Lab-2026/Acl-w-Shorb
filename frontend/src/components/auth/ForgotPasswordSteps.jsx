// Display-only steps: useForgotPassword owns the recovery state and API calls.
import { useEffect, useRef } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, CircleAlert, KeyRound, Loader2, LockKeyhole, Mail, ShieldCheck } from 'lucide-react';
import OtpInput from './OtpInput';
import PasswordInput from './PasswordInput';
import PasswordChecklist from './PasswordChecklist';

function StepHeader({ icon: Icon, title, children }) {
  const heading = useRef(null);
  useEffect(() => { heading.current?.focus(); }, []);
  return (
    <div className="login-panel-heading">
      <span className="login-lock-mark"><Icon size={23} strokeWidth={1.6} aria-hidden="true" /></span>
      <h2 id="reset-title" ref={heading} tabIndex={-1}>{title}</h2>
      <p>{children}</p>
    </div>
  );
}

function ErrorMessage({ message }) {
  if (!message) return null;
  return <div role="alert" className="login-error"><CircleAlert size={18} aria-hidden="true" /><p>{message}</p></div>;
}

function SubmitButton({ loading, loadingText, children }) {
  return (
    <>
      <button type="submit" disabled={loading} className="login-submit">
        {loading ? <><Loader2 size={19} className="login-spinner" aria-hidden="true" /><span>{loadingText}</span></> : <><span>{children}</span><ArrowRight size={18} aria-hidden="true" /></>}
      </button>
      <span className="login-sr-only" role="status">{loading ? loadingText : ''}</span>
    </>
  );
}

const onSubmit = (action, loading) => (event) => {
  event.preventDefault();
  if (!loading) action();
};

export function EmailStep({ flow }) {
  return (
    <form onSubmit={onSubmit(flow.sendCode, flow.loading)} className="login-form reset-form" noValidate>
      <StepHeader icon={KeyRound} title="Forgot your password?">
        Enter your university email. We’ll send you a 6-digit code to get you back in.
      </StepHeader>
      <ErrorMessage message={flow.error} />
      <div className="login-field">
        <label htmlFor="reset-email">University email</label>
        <div className="login-input-wrap">
          <Mail size={18} strokeWidth={1.7} aria-hidden="true" />
          <input id="reset-email" name="email" type="email" value={flow.email} onChange={(e) => flow.setEmail(e.target.value)} autoComplete="email" autoCapitalize="none" spellCheck={false} readOnly={flow.loading} placeholder="name@guc.edu.eg" required />
        </div>
      </div>
      <SubmitButton loading={flow.loading} loadingText="Sending code…">Send code</SubmitButton>
      {flow.canReturnToCode && (
        <button type="button" onClick={flow.backToCode} disabled={flow.loading} className="reset-text-button">
          Continue to verification code <ArrowRight size={16} aria-hidden="true" />
        </button>
      )}
    </form>
  );
}

export function CodeStep({ flow }) {
  return (
    <form onSubmit={onSubmit(flow.verifyCode, flow.loading)} className="login-form reset-form">
      <StepHeader icon={ShieldCheck} title="Check your inbox.">
        Enter the code sent to <strong>{flow.email.trim()}</strong>.
        {flow.expiresInMinutes && ` It expires in ${flow.expiresInMinutes} minutes.`}
      </StepHeader>
      {!flow.error && flow.notice && <div className="reset-notice" role="status">{flow.notice}</div>}
      <ErrorMessage message={flow.error} />
      <div className="login-field">
        <p id="reset-code-label" className="reset-field-label">Verification code</p>
        <OtpInput value={flow.code} onChange={flow.setCode} disabled={flow.loading} hasError={Boolean(flow.error)} />
      </div>
      <SubmitButton loading={flow.loading} loadingText="Verifying…">Verify code</SubmitButton>
      <div className="reset-code-actions">
        <button type="button" onClick={flow.backToEmail} disabled={flow.loading} className="reset-text-button">
          <ArrowLeft size={15} aria-hidden="true" />Change email
        </button>
        <button type="button" onClick={flow.resendCode} disabled={flow.cooldown > 0 || flow.loading} className="reset-text-button">
          {flow.cooldown > 0 ? `Resend code in ${flow.cooldown}s` : 'Resend code'}
        </button>
      </div>
    </form>
  );
}

export function NewPasswordStep({ flow }) {
  const showMatch = flow.confirmPassword.length > 0;
  const matches = flow.password === flow.confirmPassword;
  return (
    <form onSubmit={onSubmit(flow.submitPassword, flow.loading)} className="login-form reset-form" noValidate>
      <StepHeader icon={LockKeyhole} title="A fresh start.">Choose a new password that meets the requirements below.</StepHeader>
      <ErrorMessage message={flow.error} />
      <PasswordInput label="New password" value={flow.password} onChange={flow.setPassword} disabled={flow.loading} describedBy="reset-password-rules" />
      <PasswordChecklist password={flow.password} />
      <div>
        <PasswordInput label="Re-enter new password" value={flow.confirmPassword} onChange={flow.setConfirmPassword} disabled={flow.loading} describedBy={showMatch ? 'reset-password-match' : undefined} invalid={showMatch && !matches} />
        {showMatch && <p id="reset-password-match" className={`reset-match ${matches ? 'reset-match-success' : 'login-field-error'}`} aria-live="polite">{matches ? 'Passwords match' : 'Passwords do not match'}</p>}
      </div>
      <SubmitButton loading={flow.loading} loadingText="Updating password…">Update password</SubmitButton>
    </form>
  );
}

export function DoneStep({ onDone }) {
  return (
    <div className="login-form reset-form reset-done">
      <StepHeader icon={CheckCircle2} title="You’re all set.">Your password has been updated. Sign in with your new password to pick up where you left off.</StepHeader>
      <button type="button" onClick={onDone} className="login-submit">Back to sign in <ArrowRight size={18} aria-hidden="true" /></button>
    </div>
  );
}
