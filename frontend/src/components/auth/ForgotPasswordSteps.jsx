// Display-only steps: useForgotPassword owns the recovery state and API calls.
import { useEffect, useRef } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, KeyRound, LockKeyhole, Mail, ShieldCheck } from 'lucide-react';
import { AuthHeading } from './AuthPageLayout';
import { AuthError, AuthInput, AuthSubmitButton, AuthTextButton } from './AuthControls';
import OtpInput from './OtpInput';
import PasswordInput from './PasswordInput';
import PasswordChecklist from './PasswordChecklist';

function StepHeader({ icon, title, children, success = false }) {
  const heading = useRef(null);
  useEffect(() => { heading.current?.focus(); }, []);
  return (
    <AuthHeading icon={icon} id="reset-title" title={title} headingRef={heading} focusable success={success} className="mb-2">
      {children}
    </AuthHeading>
  );
}

const onSubmit = (action, loading) => (event) => {
  event.preventDefault();
  if (!loading) action();
};

export function EmailStep({ flow }) {
  return (
    <form onSubmit={onSubmit(flow.sendCode, flow.loading)} className="flex flex-col gap-5" noValidate>
      <StepHeader icon={KeyRound} title="Forgot your password?">
        Enter your university email. We’ll send you a 6-digit code to get you back in.
      </StepHeader>
      <AuthError message={flow.error} />
      <AuthInput
        label="University email"
        icon={Mail}
        id="reset-email"
        name="email"
        type="email"
        value={flow.email}
        onChange={(e) => flow.setEmail(e.target.value)}
        autoComplete="email"
        autoCapitalize="none"
        spellCheck={false}
        readOnly={flow.loading}
        placeholder="name@guc.edu.eg"
        required
      />
      <AuthSubmitButton loading={flow.loading} loadingText="Sending code…" className="mt-2">Send code</AuthSubmitButton>
      {flow.canReturnToCode && (
        <AuthTextButton onClick={flow.backToCode} disabled={flow.loading}>
          Continue to verification code <ArrowRight size={16} aria-hidden="true" />
        </AuthTextButton>
      )}
    </form>
  );
}

export function CodeStep({ flow }) {
  return (
    <form onSubmit={onSubmit(flow.verifyCode, flow.loading)} className="flex flex-col gap-5">
      <StepHeader icon={ShieldCheck} title="Check your inbox.">
        Enter the code sent to <strong>{flow.email.trim()}</strong>.
        {flow.expiresInMinutes && ` It expires in ${flow.expiresInMinutes} minutes.`}
      </StepHeader>
      {!flow.error && flow.notice && <div className="rounded-xl bg-auth-notice-surface p-[.85rem] text-auth-label leading-[1.6] text-auth-notice" role="status">{flow.notice}</div>}
      <AuthError message={flow.error} />
      <div>
        <p id="reset-code-label" className="mb-2 text-auth-label font-semibold">Verification code</p>
        <OtpInput value={flow.code} onChange={flow.setCode} disabled={flow.loading} hasError={Boolean(flow.error)} />
      </div>
      <AuthSubmitButton loading={flow.loading} loadingText="Verifying…" className="mt-2">Verify code</AuthSubmitButton>
      <div className="flex flex-wrap justify-between gap-x-3 gap-y-1">
        <AuthTextButton onClick={flow.backToEmail} disabled={flow.loading}>
          <ArrowLeft size={15} aria-hidden="true" />Change email
        </AuthTextButton>
        <AuthTextButton onClick={flow.resendCode} disabled={flow.cooldown > 0 || flow.loading}>
          {flow.cooldown > 0 ? `Resend code in ${flow.cooldown}s` : 'Resend code'}
        </AuthTextButton>
      </div>
    </form>
  );
}

export function NewPasswordStep({ flow }) {
  const showMatch = flow.confirmPassword.length > 0;
  const matches = flow.password === flow.confirmPassword;
  return (
    <form onSubmit={onSubmit(flow.submitPassword, flow.loading)} className="flex flex-col gap-5" noValidate>
      <StepHeader icon={LockKeyhole} title="A fresh start.">Choose a new password that meets the requirements below.</StepHeader>
      <AuthError message={flow.error} />
      <PasswordInput label="New password" value={flow.password} onChange={flow.setPassword} disabled={flow.loading} describedBy="reset-password-rules" />
      <PasswordChecklist password={flow.password} />
      <div>
        <PasswordInput label="Re-enter new password" value={flow.confirmPassword} onChange={flow.setConfirmPassword} disabled={flow.loading} describedBy={showMatch ? 'reset-password-match' : undefined} invalid={showMatch && !matches} />
        {showMatch && <p id="reset-password-match" className={`mt-2 text-xs leading-normal ${matches ? 'text-auth-success' : 'text-auth-error'}`} aria-live="polite">{matches ? 'Passwords match' : 'Passwords do not match'}</p>}
      </div>
      <AuthSubmitButton loading={flow.loading} loadingText="Updating password…" className="mt-2">Update password</AuthSubmitButton>
    </form>
  );
}

export function DoneStep({ onDone }) {
  return (
    <div className="flex flex-col gap-5">
      <StepHeader icon={CheckCircle2} title="You’re all set." success>Your password has been updated. Sign in with your new password to pick up where you left off.</StepHeader>
      <AuthSubmitButton type="button" onClick={onDone} className="mt-2">Back to sign in</AuthSubmitButton>
    </div>
  );
}
