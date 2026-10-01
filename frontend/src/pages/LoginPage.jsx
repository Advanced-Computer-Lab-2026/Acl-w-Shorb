import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Lock, Mail, Loader2, GraduationCap } from 'lucide-react';
import useAuth from '../context/useAuth';
import { homeFor } from '../constants/roles';
import { EMAIL_DOMAIN_MESSAGE, isGucEmail } from '../utils/validation';
import errorMessage from '../utils/errorMessage';
import ForgotPasswordModal from '../components/auth/ForgotPasswordModal';

const LoginPage = () => {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [formData, setFormData] = useState({
    email: '',
    password: '',
  });
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState(location.state?.message || '');
  const [loading, setLoading] = useState(false);
  const [showForgotPassword, setShowForgotPassword] = useState(false);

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
      navigate(homeFor(user), { replace: true });
    } catch (err) {
      setError(errorMessage(err, 'Invalid email or password. Please try again.'));
      setLoading(false);
    }
  };

  // After a successful reset: close the pop-up and pre-fill the email so the user can sign in.
  const handlePasswordReset = (email) => {
    setShowForgotPassword(false);
    setFormData({ email, password: '' });
    setError('');
  };

  return (
    <div className="min-h-screen w-full flex bg-white">
      {/* LEFT SIDE: Branding & Visuals */}
      <div className="hidden lg:flex lg:w-1/2 bg-indigo-900 relative overflow-hidden items-center justify-center p-12">
        {/* Decorative Background Elements */}
        <div className="absolute top-0 left-0 w-full h-full opacity-20">
          <div className="absolute -top-24 -left-24 w-96 h-96 bg-indigo-500 rounded-full blur-3xl"></div>
          <div className="absolute bottom-0 right-0 w-64 h-64 bg-blue-400 rounded-full blur-3xl"></div>
        </div>

        <div className="relative z-10 text-center max-w-lg">
          <div className="flex justify-center mb-6">
            <div className="bg-white/10 p-4 rounded-2xl backdrop-blur-sm">
              <GraduationCap className="w-16 h-16 text-white" />
            </div>
          </div>
          <h1 className="text-4xl md:text-5xl font-bold text-white mb-6 leading-tight">
            Unlock Your Academic <br />
            <span className="text-indigo-300">Potential</span>
          </h1>
          <p className="text-indigo-100 text-lg mb-8 leading-relaxed">
            Access your courses, grades, and university resources in one unified portal.
          </p>
          <div className="flex gap-4 justify-center text-indigo-200 text-sm font-medium">
            <span className="px-3 py-1 bg-indigo-800/50 rounded-full border border-indigo-700">Student Portal</span>
            <span className="px-3 py-1 bg-indigo-800/50 rounded-full border border-indigo-700">Faculty Access</span>
            <span className="px-3 py-1 bg-indigo-800/50 rounded-full border border-indigo-700">Staff Login</span>
          </div>
        </div>
      </div>

      {/* RIGHT SIDE: Login Form */}
      <div className="w-full lg:w-1/2 flex items-center justify-center p-8 sm:p-12 lg:p-24 bg-gray-50">
        <div className="w-full max-w-md space-y-8">
          {/* Header */}
          <div className="text-center lg:text-left">
            <h2 className="text-3xl font-bold text-gray-900">Welcome Back</h2>
            <p className="text-gray-500 mt-2">Please enter your credentials to access your account</p>
          </div>

          {/* Error Message */}
          {error && (
            <div className="bg-red-50 border-l-4 border-red-500 text-red-700 p-4 rounded-md text-sm flex items-start gap-3 animate-in fade-in slide-in-from-top-2">
              <div className="mt-0.5">
                <Lock className="w-4 h-4" />
              </div>
              <p>{error}</p>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-6">
            {/* Email Field */}
            <div className="space-y-2">
              <label className="text-sm font-semibold text-gray-700 block">University Email</label>
              <div className="relative group">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-400 group-focus-within:text-indigo-600 transition-colors">
                  <Mail className="w-5 h-5" />
                </div>
                <input
                  type="email"
                  name="email"
                  value={formData.email}
                  onChange={handleChange}
                  className="block w-full pl-10 pr-3 py-3 bg-white border border-gray-200 rounded-xl text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all"
                  placeholder="name@guc.edu.eg"
                  required
                />
              </div>
            </div>

            {/* Password Field */}
            <div className="space-y-2">
              <label className="text-sm font-semibold text-gray-700 block">Password</label>
              <div className="relative group">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-400 group-focus-within:text-indigo-600 transition-colors">
                  <Lock className="w-5 h-5" />
                </div>
                <input
                  type={showPassword ? "text" : "password"}
                  name="password"
                  value={formData.password}
                  onChange={handleChange}
                  className="block w-full pl-10 pr-12 py-3 bg-white border border-gray-200 rounded-xl text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all"
                  placeholder="••••••••"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 pr-3 flex items-center text-gray-400 hover:text-gray-600 transition-colors"
                >
                  {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>
            </div>

            {/* Forgot Password */}
            <div className="flex justify-end">
              <button
                type="button"
                className="text-sm font-medium text-indigo-600 hover:text-indigo-500 transition-colors"
                onClick={() => setShowForgotPassword(true)}
              >
                Forgot password?
              </button>
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={loading}
              className="w-full flex items-center justify-center gap-2 bg-indigo-600 text-white py-3 px-4 rounded-xl font-semibold hover:bg-indigo-700 active:scale-[0.98] transition-all disabled:bg-indigo-400 disabled:cursor-not-allowed shadow-lg shadow-indigo-200"
            >
              {loading ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <span>Signing in...</span>
                </>
              ) : (
                'Sign In'
              )}
            </button>
          </form>

          {/* Footer */}
          <p className="text-center text-sm text-gray-500">
            Don't have an account?{' '}
            <a href="#" className="text-indigo-600 font-semibold hover:underline">
              Contact Administration
            </a>
          </p>
        </div>
      </div>

      <ForgotPasswordModal
        open={showForgotPassword}
        initialEmail={formData.email}
        onClose={() => setShowForgotPassword(false)}
        onDone={handlePasswordReset}
      />
    </div>
  );
};

export default LoginPage;