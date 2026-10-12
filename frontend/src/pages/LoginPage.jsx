import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowUpRight, LockKeyhole, Mail } from 'lucide-react';
import useAuth from '../context/useAuth';
import { homeFor } from '../constants/roles';
import { EMAIL_DOMAIN_MESSAGE, isGucEmail } from '../utils/validation';
import errorMessage from '../utils/errorMessage';
import AuthPageLayout, { AuthHeading, AuthPanel } from '../components/auth/AuthPageLayout';
import { AuthError, AuthInput, AuthSubmitButton } from '../components/auth/AuthControls';
import PasswordInput from '../components/auth/PasswordInput';

const LoginPage = () => {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const emailRef = useRef(null);
  const submitting = useRef(false);
  const [formData, setFormData] = useState({ email: location.state?.email || '', password: '' });
  const [error, setError] = useState(location.state?.message || '');
  const [emailTouched, setEmailTouched] = useState(false);
  const [loading, setLoading] = useState(false);
  const invalidEmail = emailTouched && !isGucEmail(formData.email);

  // Consume redirect messages once, preserving the existing history behavior.
  useEffect(() => {
    if (location.state?.message) navigate(location.pathname, { replace: true, state: null });
  }, [location.state, location.pathname, navigate]);

  useEffect(() => {
    const previousTitle = document.title;
    document.title = 'Sign in · GUC Academic Portal';
    return () => { document.title = previousTitle; };
  }, []);

  const handleChange = (event) => {
    const { name, value } = event.target;
    setFormData((current) => ({ ...current, [name]: value }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submitting.current) return;
    setError('');
    if (!isGucEmail(formData.email)) {
      setEmailTouched(true);
      emailRef.current?.focus();
      return;
    }
    submitting.current = true;
    setLoading(true);
    try {
      const user = await login(formData.email.trim(), formData.password);
      navigate(homeFor(user), { replace: true });
    } catch (err) {
      setError(errorMessage(err, 'Invalid email or password. Please try again.'));
      submitting.current = false;
      setLoading(false);
    }
  };

  return (
    <AuthPageLayout>
      <AuthPanel aria-labelledby="login-title">
        <AuthHeading icon={LockKeyhole} id="login-title" title="Welcome back." className="mb-8">
          Sign in with your university account.
        </AuthHeading>

        <AuthError message={error} className="mb-5" />

        <form onSubmit={handleSubmit} className="flex flex-col gap-5" aria-busy={loading}>
          <div>
            <AuthInput
              label="University email"
              icon={Mail}
              ref={emailRef}
              id="login-email"
              type="email"
              name="email"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              value={formData.email}
              onChange={handleChange}
              onBlur={() => { if (formData.email) setEmailTouched(true); }}
              invalid={invalidEmail}
              aria-describedby={invalidEmail ? 'login-email-error' : undefined}
              placeholder="name@guc.edu.eg"
              readOnly={loading}
              required
            />
            {invalidEmail && <p id="login-email-error" className="mt-2 text-xs leading-normal text-auth-error" aria-live="polite">{EMAIL_DOMAIN_MESSAGE}</p>}
          </div>

          <PasswordInput
            label="Password"
            id="login-password"
            name="password"
            autoComplete="current-password"
            value={formData.password}
            onChange={(password) => setFormData((current) => ({ ...current, password }))}
            placeholder="Enter your password"
            readOnly={loading}
            required
          />

          <div className="-mt-[.8rem] flex justify-end"><Link className="inline-flex min-h-11 items-center text-auth-label font-medium text-auth-blue" to="/forgot-password" state={{ email: formData.email }}>Forgot password?</Link></div>
          <AuthSubmitButton loading={loading} loadingText="Signing in…" statusText="Signing in. Please wait." className="-mt-2">Sign in</AuthSubmitButton>
        </form>

        <div className="mt-7 border-t border-auth-divider pt-6 text-center text-auth-label">
          <p className="text-auth-muted">New to the portal?</p>
          <a className="inline-flex min-h-11 items-center justify-center gap-[.3rem] font-medium text-auth-blue" href="mailto:coordinator@guc.edu.eg">Contact administration <ArrowUpRight size={14} aria-hidden="true" /></a>
        </div>
      </AuthPanel>
    </AuthPageLayout>
  );
};

export default LoginPage;
