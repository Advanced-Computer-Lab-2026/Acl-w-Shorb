import { Navigate } from 'react-router-dom';
import useAuth from '../context/useAuth';
import { homeFor } from '../constants/roles';

export default function StudentTypeRoute({ type, children }) {
  const { user } = useAuth();
  return user?.studentType === type ? children : <Navigate to={homeFor(user)} replace />;
}
