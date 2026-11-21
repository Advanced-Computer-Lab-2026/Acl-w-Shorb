// Top bar for every logged-in area: menu toggle, the user's name and role, and logout.
import { Menu, X } from 'lucide-react';
import useAuth from '../../context/useAuth';
import { ROLE_LABELS } from '../../constants/roles';
import LogoutButton from './LogoutButton';

export default function TopNav({ menuOpen, menuButtonRef, onToggleMenu }) {
  const { user } = useAuth();
  const MenuIcon = menuOpen ? X : Menu;

  return (
    <header className="flex items-center justify-between gap-4 border-b border-gray-200 bg-white px-4 py-3 sm:px-6 lg:pl-[18px]">
      <button
        ref={menuButtonRef}
        type="button"
        onClick={onToggleMenu}
        aria-controls="app-sidebar"
        aria-expanded={menuOpen}
        aria-label={menuOpen ? 'Close menu' : 'Open menu'}
        className="grid size-11 shrink-0 place-items-center rounded-lg text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600"
      >
        <MenuIcon className="size-5" aria-hidden="true" />
      </button>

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
