import { Navigate, Outlet, useLocation, useMatch } from 'react-router-dom';
import useAuth from '../../context/useAuth';
import { STUDENT_TYPES } from '../../constants/student';
import ExtraHoursListPage from './ExtraHoursListPage';
import { isExtraHoursSettlement } from './extraHoursView';

export default function ExtraHoursWorkspace() {
  const { user } = useAuth();
  const { search, state } = useLocation();
  const match = useMatch('/extra-hours/:id');
  const student = user.role === 'student' && user.studentType === STUDENT_TYPES.ADVISING;
  if (user.role === 'student' && !student) return <Navigate to="/student" replace />;
  if (!student || match?.params.id === 'new' || (match && isExtraHoursSettlement(new URLSearchParams(search)))) return <Outlet />;

  return (
    <>
      <ExtraHoursListPage backgroundSearch={match ? state?.listSearch ?? '' : undefined} />
      {match && <Outlet />}
    </>
  );
}
