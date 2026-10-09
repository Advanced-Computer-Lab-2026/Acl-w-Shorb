// The one logout button, shared by the top bar and the placeholder home pages.
import { useState } from 'react';
import { LogOut, Loader2 } from 'lucide-react';
import useAuth from '../../context/useAuth';

export default function LogoutButton() {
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
      className="p-2 rounded-lg text-red-600 hover:bg-red-50 hover:text-red-700 transition-colors disabled:opacity-50"
    >
      {loggingOut ? <Loader2 className="w-5 h-5 animate-spin" /> : <LogOut className="w-5 h-5" />}
    </button>
  );
}
