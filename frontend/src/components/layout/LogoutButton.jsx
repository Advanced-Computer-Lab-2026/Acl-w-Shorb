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
      className="sidebar-logout"
      aria-label={loggingOut ? 'Logging out' : 'Log out'}
      title="Log out"
    >
      {loggingOut ? <Loader2 className="motion-safe:animate-spin" aria-hidden="true" /> : <LogOut aria-hidden="true" />}
      <span>{loggingOut ? 'Logging out…' : 'Log out'}</span>
    </button>
  );
}
