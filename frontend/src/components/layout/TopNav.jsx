// Top bar for every logged-in area: menu button (small screens), the user's name and role, and logout.
import { Menu } from 'lucide-react';
import useAuth from '../../context/useAuth';
import { ROLE_LABELS } from '../../constants/roles';
import LogoutButton from './LogoutButton';

export default function TopNav({ onOpenMenu }) {
  const { user } = useAuth();

  return (
    <header className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-gray-200 bg-white px-4 py-3 sm:px-6">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onOpenMenu}
          aria-label="Open menu"
          className="p-2 rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-700 transition-colors lg:hidden"
        >
          <Menu className="w-5 h-5" />
        </button>
      </div>

      <div className="ml-auto flex items-center gap-3">
        <div className="min-w-0 text-right">
          <p className="max-w-[12rem] truncate text-sm font-semibold text-gray-900">{user.fullName}</p>
          <p className="text-xs text-gray-500">{ROLE_LABELS[user.role]}</p>
        </div>
        <LogoutButton />
      </div>
    </header>
  );
}
