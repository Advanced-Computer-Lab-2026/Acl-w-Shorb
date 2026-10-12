import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import AuthPageLayout, { AuthPanel } from '../components/auth/AuthPageLayout';
import { AuthTextButton } from '../components/auth/AuthControls';
import { EmailStep, CodeStep, NewPasswordStep, DoneStep } from '../components/auth/ForgotPasswordSteps';
import useForgotPassword, { STEPS } from '../hooks/useForgotPassword';

export default function ForgotPasswordPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const flow = useForgotPassword(location.state?.email || '');
  useEffect(() => {
    const previousTitle = document.title;
    document.title = 'Reset password · GUC Academic Portal';
    return () => { document.title = previousTitle; };
  }, []);
  const returnToLogin = () => {
    navigate('/login', { replace: true, state: { email: flow.email.trim(), animateEntry: true } });
  };

  return (
    <AuthPageLayout>
      <AuthPanel aria-labelledby="reset-title">
        <div key={flow.step} className="auth-step">
          {flow.step === STEPS.EMAIL && <EmailStep flow={flow} />}
          {flow.step === STEPS.CODE && <CodeStep flow={flow} />}
          {flow.step === STEPS.PASSWORD && <NewPasswordStep flow={flow} />}
          {flow.step === STEPS.DONE && <DoneStep onDone={returnToLogin} />}
        </div>
        {flow.step !== STEPS.DONE && (
          <AuthTextButton
            onClick={returnToLogin}
            className="mt-6 w-full border-t border-auth-divider pt-4"
          >
            <ArrowLeft size={16} aria-hidden="true" />
            Back to sign in
          </AuthTextButton>
        )}
      </AuthPanel>
    </AuthPageLayout>
  );
}
