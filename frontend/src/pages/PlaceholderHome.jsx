// Temporary home page for every role until the real dashboards are built.
import useAuth from '../context/useAuth';
import { ROLE_LABELS } from '../constants/roles';
import LogoutButton from '../components/layout/LogoutButton';

export default function PlaceholderHome() {
  const { user } = useAuth();

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 p-6">
      <div className="flex items-center gap-4 bg-white border border-gray-200 rounded-2xl shadow-sm px-6 py-4">
        <p className="text-lg font-semibold text-gray-900">Logged in: {ROLE_LABELS[user.role]}</p>
        <LogoutButton />
      </div>
    </div>
  );
}
