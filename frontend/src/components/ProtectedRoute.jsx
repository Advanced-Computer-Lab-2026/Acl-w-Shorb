// Wraps every role area. Not logged in → /login with a message (none right after a normal logout).
// Wrong role → the user's own home.
import { Navigate } from 'react-router-dom';
import useAuth from '../context/useAuth';
import { homeFor } from '../constants/roles';
import { LOGIN_REQUIRED_MESSAGE } from '../constants/messages';
import FullPageLoader from './FullPageLoader';

export default function ProtectedRoute({ roles, children }) {
  const { user, loading, loggedOut } = useAuth();

  if (loading) return <FullPageLoader />;
  if (!user) return <Navigate to="/login" replace state={loggedOut ? undefined : { message: LOGIN_REQUIRED_MESSAGE }} />;
  if (roles && !roles.includes(user.role)) return <Navigate to={homeFor(user)} replace />;
  return children;
}
