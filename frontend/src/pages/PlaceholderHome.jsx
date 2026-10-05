// Temporary home page for every role until the real dashboards are built.
import { useState } from 'react';
import { LogOut, Loader2 , ArrowRight } from 'lucide-react';
import useAuth from '../context/useAuth';
import { ROLE_LABELS } from '../constants/roles';
import { Link } from 'react-router-dom';

export default function PlaceholderHome() {
  const { user, logout } = useAuth();
  const [loggingOut, setLoggingOut] = useState(false);

  const handleLogout = async () => {
    setLoggingOut(true);
    await logout(); // clearing the user makes ProtectedRoute send us to /login
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 p-6">
      <div className="flex items-center gap-4 bg-white border border-gray-200 rounded-2xl shadow-sm px-6 py-4">
        <p className="text-lg font-semibold text-gray-900">Logged in: {ROLE_LABELS[user.role]}</p>
        <button
          type="button"
          onClick={handleLogout}
          disabled={loggingOut}
          title="Log out"
          aria-label="Log out"
          className="p-2 rounded-lg text-red-600 hover:bg-red-50 hover:text-red-700 transition-colors disabled:opacity-50"
        > 
          {loggingOut ? <Loader2 className="w-5 h-5 animate-spin" /> : <LogOut className="w-5 h-5" />}
        </button>


        <Link
          to="/students"
          className="flex items-center gap-1 px-3 py-2 rounded-lg text-sm font-medium text-indigo-600 hover:bg-indigo-50 transition-colors"
        >
          Go to Some Page
          <ArrowRight className="w-4 h-4" />
        </Link>
      </div>
    </div>
  );
}
