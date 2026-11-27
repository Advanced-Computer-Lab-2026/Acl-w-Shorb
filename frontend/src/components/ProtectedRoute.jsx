// Wraps every role area. Not logged in → /login with a message (none right after a normal logout;
// "Your session has expired" when a request found the session gone).
// Wrong role → the user's own home.
import { useEffect } from 'react';
import { Navigate } from 'react-router-dom';
import useAuth from '../context/useAuth';
import { homeFor } from '../constants/roles';
import { LOGIN_REQUIRED_MESSAGE, SESSION_EXPIRED_MESSAGE } from '../constants/messages';
import FullPageLoader from './FullPageLoader';

export default function ProtectedRoute({ roles, children }) {
  const { user, loading, loggedOut, sessionExpired, returnTo, clearReturnTo } = useAuth();

  // Back inside the app after logging in again: the saved page (see AuthProvider) has been used.
  useEffect(() => {
    if (user && returnTo) clearReturnTo();
  }, [user, returnTo, clearReturnTo]);

  if (loading) return <FullPageLoader />;
  if (!user) {
    const message = sessionExpired ? SESSION_EXPIRED_MESSAGE : LOGIN_REQUIRED_MESSAGE;
    return <Navigate to="/login" replace state={loggedOut && !sessionExpired ? undefined : { message }} />;
  }
  if (roles && !roles.includes(user.role)) return <Navigate to={homeFor(user)} replace />;
  return children;
}
