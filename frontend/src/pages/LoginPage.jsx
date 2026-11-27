import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import useAuth from '../context/useAuth';
import { homeFor } from '../constants/roles';
import { EMAIL_DOMAIN_MESSAGE, isGucEmail } from '../utils/validation';
import errorMessage from '../utils/errorMessage';
import PasswordInput from '../components/auth/PasswordInput';

const LoginPage = () => {
  const { login, returnTo } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [formData, setFormData] = useState({
    email: location.state?.email || '',
    password: '',
  });
  const [error, setError] = useState(location.state?.message || '');
  const [loading, setLoading] = useState(false);

  // Show a redirect message (e.g. "Please log in to access this page.") only once:
  // remove it from the browser history so a refresh or Back doesn't show it again.
  useEffect(() => {
    if (location.state?.message) navigate(location.pathname, { replace: true, state: null });
  }, [location.state, location.pathname, navigate]);

  const handleChange = (e) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value,
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!isGucEmail(formData.email)) {
      setError(EMAIL_DOMAIN_MESSAGE);
      return;
    }
    setLoading(true);
    try {
      const user = await login(formData.email.trim(), formData.password);
      // After an expired session, go back to the page the user was on (ProtectedRoute redirects if it is not for their role).
      navigate(returnTo || homeFor(user), { replace: true }); // GuestRoute clears returnTo once it has been used
    } catch (err) {
      setError(errorMessage(err, 'Invalid email or password. Please try again.'));
      setLoading(false);
    }
  };

  return (
    <>
      <h1>Sign in</h1>
      <form onSubmit={handleSubmit} className="space-y-6">
        <div className="space-y-2">
          <label htmlFor="login-email">University email</label>
          <input id="login-email" type="email" name="email" autoComplete="username" required
            value={formData.email} onChange={handleChange} placeholder="name@guc.edu.eg" />
        </div>
        <PasswordInput label="Password" id="login-password" name="password" placeholder="Password*" required autoComplete="current-password"
          value={formData.password} onChange={(password) => setFormData((current) => ({ ...current, password }))} />
        {/* The error sits on the same line as "Forgot password?", under the fields it is about. */}
        <div className="flex items-start justify-between gap-4">
          {error ? <p role="alert" className="auth-error min-w-0 flex-1">{error}</p> : <span aria-hidden="true" />}
          <Link className="auth-link block w-fit shrink-0" to="/forgot-password" state={{ email: formData.email }}>Forgot password?</Link>
        </div>
        <button type="submit" className="auth-primary" disabled={loading}>
          {loading && <Loader2 size={16} className="motion-safe:animate-spin" />}
          {loading ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </>
  );
};

export default LoginPage;
