// Temporary home page for every role until the real dashboards are built.
import { Link } from 'react-router-dom';
import { ArrowUpRight, BookOpenText, UserRound, CalendarDays } from 'lucide-react';
import useAuth from '../context/useAuth';
import { ROLE_LABELS, ROLES } from '../constants/roles';
import LogoutButton from '../components/layout/LogoutButton';

export default function PlaceholderHome() {
  const { user } = useAuth();

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 p-6">
      <div className="flex flex-wrap items-center gap-4 bg-white border border-gray-200 rounded-2xl shadow-sm px-6 py-4">
        <p className="text-lg font-semibold text-gray-900">Logged in: {ROLE_LABELS[user.role]}</p>
        {user.role === ROLES.STUDENT && (
          <Link
            to="/student/transaction-history"
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-50 px-3 py-2 text-sm font-semibold text-indigo-800 transition-colors hover:bg-indigo-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
          >
            Wallet history
            <ArrowUpRight aria-hidden="true" className="h-4 w-4" />
          </Link>
        )}
        {user.role === ROLES.STUDENT && user.studentType === 'advising' && (
          <Link
            to="/student/scheduling-preferences"
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
          >
            <CalendarDays aria-hidden="true" className="h-4 w-4" />
            Scheduling Preferences
          </Link>
        )}
        {[ROLES.STUDENT, ROLES.ADVISOR, ROLES.COORDINATOR].includes(user.role) && (
          <Link
            to={`/${user.role === ROLES.STUDENT ? 'student' : user.role}/academic-history`}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
          >
            <BookOpenText aria-hidden="true" className="h-4 w-4" />
            Academic History
          </Link>
        )}
        <LogoutButton />


        {[ROLES.COORDINATOR, ROLES.ADMINISTRATOR].includes(user.role) && (
          <Link
            to="/students"
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
          >
            <UserRound aria-hidden="true" className="h-4 w-4" />
            Student Management
          </Link>
        )}
      </div>
      <div className="flex items-center gap-4 bg-white border border-gray-200 rounded-2xl shadow-sm px-6 py-4">
        {user.role === ROLES.STUDENT && (
          <Link
            to="/student/schedule"
            className="inline-flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium text-indigo-600 bg-indigo-50 hover:bg-indigo-100 transition-colors"
          >
            <CalendarDays className="w-4 h-4" />
            My Schedule
          </Link>
          )}

          {user.role === ROLES.STUDENT && (
          <Link
            to="/student/schedule/swap"
            className="inline-flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium text-indigo-600 bg-indigo-50 hover:bg-indigo-100 transition-colors"
          >
            <CalendarDays className="w-4 h-4" />
            Schedule Swap
          </Link>
          )}

         {[ROLES.COORDINATOR, ROLES.ADVISOR, ROLES.ADMINISTRATOR].includes(user.role) && (
          <Link
            to="/schedule/lookup"
            className="inline-flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium text-indigo-600 bg-indigo-50 hover:bg-indigo-100 transition-colors"
          >
            <CalendarDays className="w-4 h-4" />
            Lookup Student Schedule
          </Link>
          )}
      </div>
    </div>


  );
}
