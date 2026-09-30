// For pages only logged-out users should see (the login page). Logged-in users go to their home.
import { Navigate } from 'react-router-dom';
import useAuth from '../context/useAuth';
import { homeFor } from '../constants/roles';
import FullPageLoader from './FullPageLoader';

export default function GuestRoute({ children }) {
  const { user, loading } = useAuth();

  if (loading) return <FullPageLoader />;
  if (user) return <Navigate to={homeFor(user)} replace />;
  return children;
}
