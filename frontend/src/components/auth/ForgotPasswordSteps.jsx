// The four screens of the forgot-password page. Display only: every value and
// action comes from useForgotPassword() through the `flow` prop.
import {
  ArrowLeft, ArrowRight, CheckCircle2, KeyRound, Loader2, Lock, Mail, ShieldCheck,
} from 'lucide-react';
import OtpInput from './OtpInput';
import PasswordInput from './PasswordInput';
import PasswordChecklist from './PasswordChecklist';

function StepHeader({ icon: Icon, title, children }) {
  return (
    <div className="text-center lg:text-left">
      <div className="mx-auto lg:mx-0 mb-4 w-14 h-14 rounded-2xl bg-indigo-50 flex items-center justify-center">
        <Icon className="w-7 h-7 text-indigo-600" />
      </div>
      <h2 className="text-3xl font-bold text-gray-900">{title}</h2>
      <p className="text-gray-500 mt-2">{children}</p>
    </div>
  );
}

function ErrorMessage({ message }) {
  if (!message) return null;
  return (
    <div role="alert" className="bg-red-50 border-l-4 border-red-500 text-red-700 p-3 rounded-md text-sm">
      {message}
    </div>
  );
}

function Notice({ message }) {
  if (!message) return null;
  return <div className="bg-indigo-50 text-indigo-700 p-3 rounded-md text-sm">{message}</div>;
}

function SubmitButton({ loading, loadingText, children }) {
  return (
    <button
      type="submit"
      disabled={loading}
      className="w-full flex items-center justify-center gap-2 bg-indigo-600 text-white py-3 px-4 rounded-xl font-semibold hover:bg-indigo-700 active:scale-[0.98] transition-all disabled:bg-indigo-400 disabled:cursor-not-allowed shadow-lg shadow-indigo-200"
    >
      {loading ? (
        <>
          <Loader2 className="w-5 h-5 animate-spin" />
          <span>{loadingText}</span>
        </>
      ) : children}
    </button>
  );
}

// Runs `action` on submit instead of reloading the page.
const onSubmit = (action) => (e) => {
  e.preventDefault();
  action();
};

export function EmailStep({ flow }) {
  return (
    <form onSubmit={onSubmit(flow.sendCode)} className="space-y-6" noValidate>
      <StepHeader icon={KeyRound} title="Forgot your password?">
        Enter your GUC email and we&apos;ll send you a 6-digit code to reset it.
      </StepHeader>
      <ErrorMessage message={flow.error} />
      <div className="space-y-2">
        <label htmlFor="reset-email" className="text-sm font-semibold text-gray-700 block">University Email</label>
        <div className="relative group">
          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-400 group-focus-within:text-indigo-600 transition-colors">
            <Mail className="w-5 h-5" />
          </div>
          <input
            id="reset-email"
            type="email"
            value={flow.email}
            onChange={(e) => flow.setEmail(e.target.value)}
            autoComplete="email"
            autoFocus
            placeholder="name@guc.edu.eg"
            className="block w-full pl-10 pr-3 py-3 bg-white border border-gray-200 rounded-xl text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all"
          />
        </div>
      </div>
      <SubmitButton loading={flow.loading} loadingText="Sending code...">Send code</SubmitButton>
      {flow.canReturnToCode && (
        <button
          type="button"
          onClick={flow.backToCode}
          className="flex w-full items-center justify-center gap-1 text-sm font-medium text-gray-500 hover:text-gray-700 transition-colors"
        >
          Continue to verification code
          <ArrowRight className="w-4 h-4" />
        </button>
      )}
    </form>
  );
}

export function CodeStep({ flow }) {
  return (
    <form onSubmit={onSubmit(flow.verifyCode)} className="space-y-6">
      <StepHeader icon={ShieldCheck} title="Enter verification code">
        We sent a code to <span className="font-semibold text-gray-700">{flow.email.trim()}</span>.
        {flow.expiresInMinutes && ` It expires in ${flow.expiresInMinutes} minutes.`}
      </StepHeader>
      <Notice message={!flow.error && flow.notice} />
      <ErrorMessage message={flow.error} />
      <OtpInput value={flow.code} onChange={flow.setCode} disabled={flow.loading} hasError={Boolean(flow.error)} />
      <SubmitButton loading={flow.loading} loadingText="Verifying...">Verify code</SubmitButton>
      <div className="flex items-center justify-between text-sm">
        <button
          type="button"
          onClick={flow.backToEmail}
          className="flex items-center gap-1 font-medium text-gray-500 hover:text-gray-700 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Change email
        </button>
        <button
          type="button"
          onClick={flow.resendCode}
          disabled={flow.cooldown > 0 || flow.loading}
          className="font-medium text-indigo-600 hover:text-indigo-500 transition-colors disabled:text-gray-400 disabled:cursor-not-allowed"
        >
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
    <form onSubmit={onSubmit(flow.submitPassword)} className="space-y-5">
      <StepHeader icon={Lock} title="Choose a new password">
        Your new password must meet all the requirements below.
      </StepHeader>
      <ErrorMessage message={flow.error} />
      <PasswordInput label="New password" value={flow.password} onChange={flow.setPassword} autoFocus disabled={flow.loading} />
      <PasswordChecklist password={flow.password} />
      <div className="space-y-2">
        <PasswordInput label="Re-enter new password" value={flow.confirmPassword} onChange={flow.setConfirmPassword} disabled={flow.loading} />
        {showMatch && (
          <p className={`text-sm ${matches ? 'text-green-600' : 'text-red-600'}`}>
            {matches ? 'Passwords match' : 'Passwords do not match'}
          </p>
        )}
      </div>
      <SubmitButton loading={flow.loading} loadingText="Updating password...">Update password</SubmitButton>
    </form>
  );
}

export function DoneStep({ onDone }) {
  return (
    <div className="space-y-6">
      <div className="text-center lg:text-left">
        <div className="mx-auto lg:mx-0 mb-4 w-14 h-14 rounded-2xl bg-green-50 flex items-center justify-center">
          <CheckCircle2 className="w-7 h-7 text-green-600" />
        </div>
        <h2 className="text-3xl font-bold text-gray-900">Password updated</h2>
        <p className="text-gray-500 mt-2">Your password has been changed. You can now sign in with your new password.</p>
      </div>
      <button
        type="button"
        onClick={onDone}
        autoFocus
        className="w-full bg-indigo-600 text-white py-3 px-4 rounded-xl font-semibold hover:bg-indigo-700 active:scale-[0.98] transition-all shadow-lg shadow-indigo-200"
      >
        Back to sign in
      </button>
    </div>
  );
}
