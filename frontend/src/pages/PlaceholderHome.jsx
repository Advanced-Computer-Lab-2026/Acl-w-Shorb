// Temporary home page for every role until the real dashboards are built.
import { useState } from 'react';
import { ArrowLeftRight, Bell, CalendarClock, LogOut, Loader2, UserRound } from 'lucide-react';
import { Link } from 'react-router-dom';
import useAuth from '../context/useAuth';
import { ROLE_LABELS } from '../constants/roles';
import { STUDENT_TYPES } from '../constants/student';

function HomeCard({ to, icon: Icon, title, description }) {
  return <Link to={to} className="group rounded-2xl border border-gray-200 bg-white p-6 shadow-sm transition-colors hover:border-indigo-200 hover:bg-indigo-50/40"><div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-100 text-indigo-700 transition-colors group-hover:bg-indigo-200"><Icon className="h-5 w-5" /></div><h2 className="mt-4 text-lg font-semibold text-gray-900">{title}</h2><p className="mt-2 text-sm text-gray-500">{description}</p></Link>;
}

export default function PlaceholderHome() {
  const { user, logout } = useAuth();
  const [loggingOut, setLoggingOut] = useState(false);

  const handleLogout = async () => {
    setLoggingOut(true);
    await logout(); // clearing the user makes ProtectedRoute send us to /login
  };

  return (
    <div className="min-h-screen bg-gray-50 p-6">
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="flex flex-col gap-4 rounded-2xl border border-gray-200 bg-white p-6 shadow-sm sm:flex-row sm:items-center sm:justify-between">
          <div><p className="text-sm font-medium text-gray-500">Signed in as</p><p className="text-2xl font-bold text-gray-900">{user.fullName}</p><p className="text-sm text-gray-500">{ROLE_LABELS[user.role]}</p></div>
          <button type="button" onClick={handleLogout} disabled={loggingOut} title="Log out" aria-label="Log out" className="inline-flex items-center gap-2 rounded-xl border border-red-200 px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50">{loggingOut ? <Loader2 className="h-5 w-5 animate-spin" /> : <LogOut className="h-5 w-5" />}Log out</button>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <HomeCard to="/profile" icon={UserRound} title="Profile" description="View your profile details and account state." />
          <HomeCard to="/notifications" icon={Bell} title="Notifications" description="See alerts and mark them as read." />
          {user.role === 'student' && user.studentType === STUDENT_TYPES.NORMAL ? <HomeCard to="/student/swaps" icon={ArrowLeftRight} title="Schedule swaps" description="Review eligible whole-schedule swaps and track your requests." /> : null}
          {user.role === 'student' && user.studentType === STUDENT_TYPES.ADVISING ? <HomeCard to="/student/slot-changes/new" icon={CalendarClock} title="Request a slot change" description="Ask your advisor or coordinator to review one assigned slot." /> : null}
        </div>
      </div>
    </div>
  );
}
