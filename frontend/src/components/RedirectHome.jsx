// Used for "/" and unknown URLs: logged in → the user's home, otherwise → /login.
// `message` (optional) is shown on the login page, e.g. when someone typed a page they can't open.
import { Navigate } from 'react-router-dom';
import useAuth from '../context/useAuth';
import { homeFor } from '../constants/roles';
import FullPageLoader from './FullPageLoader';

export default function RedirectHome({ message }) {
  const { user, loading } = useAuth();

  if (loading) return <FullPageLoader />;
  if (user) return <Navigate to={homeFor(user)} replace />;
  return <Navigate to="/login" replace state={message ? { message } : undefined} />;
}
