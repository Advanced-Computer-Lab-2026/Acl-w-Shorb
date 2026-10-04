// Temporary home page for every role until the real dashboards are built.
import { useState } from 'react';
import { LogOut, Loader2, CalendarDays } from 'lucide-react';
import { Link } from 'react-router-dom';
import useAuth from '../context/useAuth';
import { ROLE_LABELS } from '../constants/roles';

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
      </div>
      <div className="flex items-center gap-4 bg-white border border-gray-200 rounded-2xl shadow-sm px-6 py-4">  
        {user.role === 'student' && (
          <Link
            to="/student/schedule"
            className="inline-flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium text-indigo-600 bg-indigo-50 hover:bg-indigo-100 transition-colors"
          >
            <CalendarDays className="w-4 h-4" />
            My Schedule
          </Link>
          )}

          {user.role === 'student' && (
          <Link
            to="/student/schedule/swap"
            className="inline-flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium text-indigo-600 bg-indigo-50 hover:bg-indigo-100 transition-colors"
          >
            <CalendarDays className="w-4 h-4" />
            Schedule Swap
          </Link>
          )}

         {(user.role === 'advisor' || user.role === 'coordinator' || user.role === 'admin')  && (
          <Link
            to="/schedule/lookup"
            className="inline-flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium text-indigo-600 bg-indigo-50 hover:bg-indigo-100 transition-colors"
          >
            <CalendarDays className="w-4 h-4" />
            Lookup Student Schedule
          </Link>
          )} 
      </div>
    </div>

    
  );
}
