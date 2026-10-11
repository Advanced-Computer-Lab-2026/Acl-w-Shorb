import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, CircleAlert, Eye, EyeOff, Loader2, LockKeyhole, Mail } from 'lucide-react';
import useAuth from '../context/useAuth';
import { homeFor } from '../constants/roles';
import { EMAIL_DOMAIN_MESSAGE, isGucEmail } from '../utils/validation';
import errorMessage from '../utils/errorMessage';
import AuthPageLayout from '../components/auth/AuthPageLayout';

const LoginPage = () => {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const emailRef = useRef(null);
  const submitting = useRef(false);
  const [formData, setFormData] = useState({ email: location.state?.email || '', password: '' });
  const [showPassword, setShowPassword] = useState(false);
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
      <section className="login-panel" aria-labelledby="login-title">
        <div className="login-panel-heading">
          <span className="login-lock-mark"><LockKeyhole size={23} strokeWidth={1.6} aria-hidden="true" /></span>
          <h2 id="login-title">Welcome back.</h2>
          <p>Sign in with your university account.</p>
        </div>

        {error && <div className="login-error" role="alert"><CircleAlert size={18} aria-hidden="true" /><p>{error}</p></div>}

        <form onSubmit={handleSubmit} className="login-form" aria-busy={loading}>
          <div className="login-field">
            <label htmlFor="login-email">University email</label>
            <div className={`login-input-wrap${invalidEmail ? ' login-input-invalid' : ''}`}>
              <Mail size={18} strokeWidth={1.7} aria-hidden="true" />
              <input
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
                aria-invalid={invalidEmail}
                aria-describedby={invalidEmail ? 'login-email-error' : undefined}
                placeholder="name@guc.edu.eg"
                readOnly={loading}
                required
              />
            </div>
            {invalidEmail && <p id="login-email-error" className="login-field-error" aria-live="polite">{EMAIL_DOMAIN_MESSAGE}</p>}
          </div>

          <div className="login-field">
            <label htmlFor="login-password">Password</label>
            <div className="login-input-wrap">
              <LockKeyhole size={18} strokeWidth={1.7} aria-hidden="true" />
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                name="password"
                autoComplete="current-password"
                value={formData.password}
                onChange={handleChange}
                placeholder="Enter your password"
                readOnly={loading}
                required
              />
              <button type="button" className="login-password-toggle" onClick={() => setShowPassword((show) => !show)} aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword} aria-controls="login-password">
                {showPassword ? <EyeOff size={19} aria-hidden="true" /> : <Eye size={19} aria-hidden="true" />}
              </button>
            </div>
          </div>

          <div className="login-recovery"><Link to="/forgot-password" state={{ email: formData.email }}>Forgot password?</Link></div>
          <button type="submit" className="login-submit" disabled={loading}>
            {loading ? <><Loader2 size={19} className="login-spinner" aria-hidden="true" /><span>Signing in…</span></> : <><span>Sign in</span><ArrowRight size={18} aria-hidden="true" /></>}
          </button>
          <span className="login-sr-only" role="status">{loading ? 'Signing in. Please wait.' : ''}</span>
        </form>

        <div className="login-account-help">
          <p>New to the portal?</p>
          <a href="mailto:coordinator@guc.edu.eg">Contact administration <ArrowUpRight size={14} aria-hidden="true" /></a>
        </div>
      </section>
    </AuthPageLayout>
  );
};

export default LoginPage;
