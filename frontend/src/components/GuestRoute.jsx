// For pages only logged-out users should see (the login page). Logged-in users go to their home.
import { Navigate } from 'react-router-dom';
import useAuth from '../context/useAuth';
import { homeFor } from '../constants/roles';
import FullPageLoader from './FullPageLoader';

export default function GuestRoute({ children }) {
  const { user, loading, returnTo } = useAuth();

  if (loading) return <FullPageLoader />;
  // After the session expired, logging in again returns to the page the user was on
  // (ProtectedRoute sends them to their own home if that page is not for their role).
  if (user) return <Navigate to={returnTo || homeFor(user)} replace />;
  return children;
}
