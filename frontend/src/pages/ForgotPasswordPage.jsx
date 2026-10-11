import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import AuthPageLayout from '../components/auth/AuthPageLayout';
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
      <section className="login-panel reset-panel" aria-labelledby="reset-title">
        <div key={flow.step} className="reset-step">
          {flow.step === STEPS.EMAIL && <EmailStep flow={flow} />}
          {flow.step === STEPS.CODE && <CodeStep flow={flow} />}
          {flow.step === STEPS.PASSWORD && <NewPasswordStep flow={flow} />}
          {flow.step === STEPS.DONE && <DoneStep onDone={returnToLogin} />}
        </div>
        {flow.step !== STEPS.DONE && (
          <button
            type="button"
            onClick={returnToLogin}
            className="reset-text-button reset-back"
          >
            <ArrowLeft size={16} aria-hidden="true" />
            Back to sign in
          </button>
        )}
      </section>
    </AuthPageLayout>
  );
}
