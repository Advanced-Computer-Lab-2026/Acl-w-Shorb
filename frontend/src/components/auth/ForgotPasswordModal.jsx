// Forgot-password pop-up (Req 2): email → 6-digit code → new password → done.
// Fades in over the login page; each step animates in inside the same box.
import { useEffect } from 'react';
import { X } from 'lucide-react';
import useForgotPassword, { STEPS } from '../../hooks/useForgotPassword';
import {
  EmailStep, CodeStep, NewPasswordStep, DoneStep,
} from './ForgotPasswordSteps';

function ForgotPasswordDialog({ initialEmail, onClose, onDone }) {
  const flow = useForgotPassword(initialEmail);

  // Escape closes the pop-up.
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-gray-900/50 backdrop-blur-sm animate-fade-in">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Reset password"
        className="relative w-full max-w-md bg-white rounded-2xl shadow-2xl p-8 animate-pop-in"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute top-4 right-4 p-1.5 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        {/* key={step} replays the enter animation every time the step changes */}
        <div key={flow.step} className="animate-step-in">
          {flow.step === STEPS.EMAIL && <EmailStep flow={flow} />}
          {flow.step === STEPS.CODE && <CodeStep flow={flow} />}
          {flow.step === STEPS.PASSWORD && <NewPasswordStep flow={flow} />}
          {flow.step === STEPS.DONE && <DoneStep onDone={() => onDone(flow.email.trim())} />}
        </div>
      </div>
    </div>
  );
}

/**
 * Props:
 *   open          show / hide the pop-up (closing it resets all its steps)
 *   initialEmail  pre-fills the email step, e.g. with what was typed on the login form
 *   onClose()     user closed it (X button or Escape)
 *   onDone(email) password was changed; the login page pre-fills this email
 */
export default function ForgotPasswordModal({
  open, initialEmail = '', onClose, onDone,
}) {
  if (!open) return null;
  return <ForgotPasswordDialog initialEmail={initialEmail} onClose={onClose} onDone={onDone} />;
}
