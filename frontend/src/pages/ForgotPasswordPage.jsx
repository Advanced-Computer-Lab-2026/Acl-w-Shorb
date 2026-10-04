

import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import AuthPageLayout from '../components/auth/AuthPageLayout';
import { EmailStep, CodeStep, NewPasswordStep, DoneStep } from '../components/auth/ForgotPasswordSteps';
import useForgotPassword, { STEPS } from '../hooks/useForgotPassword';

export default function ForgotPasswordPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const flow = useForgotPassword(location.state?.email || '');
  const returnToLogin = () => {
    navigate('/login', { replace: true, state: { email: flow.email.trim(), animateEntry: true } });
  };

  return (
    <AuthPageLayout>
      <div key={flow.step} className="animate-step-in">
        {flow.step === STEPS.EMAIL && <EmailStep flow={flow} />}
        {flow.step === STEPS.CODE && <CodeStep flow={flow} />}
        {flow.step === STEPS.PASSWORD && <NewPasswordStep flow={flow} />}
        {flow.step === STEPS.DONE && <DoneStep onDone={returnToLogin} />}
      </div>
      {flow.step !== STEPS.DONE && (
        <button
          type="button"
          onClick={returnToLogin}
          className="flex w-full items-center justify-center gap-1 text-sm font-medium text-indigo-600 hover:text-indigo-500 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to sign in
        </button>
      )}
    </AuthPageLayout>
  );
}
