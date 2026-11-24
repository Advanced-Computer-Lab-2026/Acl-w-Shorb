// The one logout button. tone="dark" is for the navy sidebar.
import { useState } from 'react';
import { LogOut, Loader2 } from 'lucide-react';
import useAuth from '../../context/useAuth';

const TONES = {
  light: 'text-red-600 hover:bg-red-50 hover:text-red-700',
  dark: 'text-red-300 hover:bg-white/10 hover:text-red-200',
};

export default function LogoutButton({ tone = 'light' }) {
  const { logout } = useAuth();
  const [loggingOut, setLoggingOut] = useState(false);

  const handleLogout = async () => {
    setLoggingOut(true);
    await logout(); // clearing the user makes ProtectedRoute send us to /login
  };

  return (
    <button
      type="button"
      onClick={handleLogout}
      disabled={loggingOut}
      title="Log out"
      aria-label="Log out"
      className={`shrink-0 p-2 rounded-lg transition-colors disabled:opacity-50 ${TONES[tone]}`}
    >
      {loggingOut ? <Loader2 className="w-5 h-5 animate-spin" /> : <LogOut className="w-5 h-5" />}
    </button>
  );
}
