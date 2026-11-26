// Left navigation for every logged-in area. Links come from constants/navigation.js.
// Full-height navy rail on desktop that expands over the page when clicked; a drawer on phones.
// The signed-in user and Log out sit at the bottom (there is no top bar).
import { NavLink } from 'react-router-dom';
import { GraduationCap } from 'lucide-react';
import useAuth from '../../context/useAuth';
import { navLinksFor } from '../../constants/navigation';
import { PROFILE_ROLES, ROLE_LABELS } from '../../constants/roles';
import LogoutButton from './LogoutButton';

// "Dr. Tarek Samir" -> "TS" (titles like Dr./Eng. are skipped).
const initials = (name = '') => name.split(/\s+/).filter((w) => w && !/^(dr|eng|prof)\.?$/i.test(w)).slice(0, 2).map((w) => w[0].toUpperCase()).join('');

function SidebarContent({ onNavigate, collapsed }) {
  const { user } = useAuth();
  const links = navLinksFor(user).filter((link) => !link.to.endsWith('/notifications'));
  const accountClass = `flex min-w-0 flex-1 items-center gap-3 p-1.5 ${collapsed ? 'lg:flex-none' : ''}`;
  const account = (
    <>
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-indigo-500 text-xs font-bold text-white" aria-hidden="true">
        {initials(user?.fullName)}
      </span>
      <span className={collapsed ? 'min-w-0 lg:sr-only' : 'min-w-0'}>
        <span className="block truncate text-sm font-semibold text-white">{user?.fullName}</span>
        <span className="block text-xs text-indigo-200">{ROLE_LABELS[user?.role]}</span>
      </span>
    </>
  );

  return (
    <>
      <div className={`flex h-14 shrink-0 items-center gap-3 border-b border-white/10 px-5 ${collapsed ? 'lg:justify-center lg:px-3' : ''}`}>
        <div className="grid size-9 shrink-0 place-items-center bg-white/10">
          <GraduationCap className="h-5 w-5 text-white" />
        </div>
        <span className={`font-serif text-xl font-semibold text-white ${collapsed ? 'lg:sr-only' : ''}`}>GUC Compass</span>
      </div>

      <nav className="py-3" aria-label="Main">
        {links.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            onClick={onNavigate}
            title={collapsed ? label : undefined}
            aria-label={label}
            // Square rows; the current page gets a lighter row and a white marker on its left edge.
            className={({ isActive }) => `flex items-center gap-3 px-6 py-2.5 text-sm transition-colors focus:outline-none focus-visible:bg-white/10 ${collapsed ? 'lg:justify-center lg:px-0' : ''} ${
              isActive ? 'bg-white/10 font-semibold text-white shadow-[inset_3px_0_0_#fff]' : 'font-medium text-indigo-200 hover:bg-white/5 hover:text-white'
            }`}
          >
            <Icon className="w-5 h-5 shrink-0" />
            <span className={collapsed ? 'lg:sr-only' : ''}>{label}</span>
          </NavLink>
        ))}
      </nav>

      <div className={`mt-auto flex items-center gap-2 border-t border-white/10 px-3 py-3 ${collapsed ? 'lg:flex-col lg:px-2' : ''}`}>
        {PROFILE_ROLES.includes(user?.role) ? (
          <NavLink
            to="/profile"
            onClick={onNavigate}
            title={collapsed ? `${user?.fullName} · open profile` : 'Open profile'}
            className={({ isActive }) => `${accountClass} transition-colors hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300 ${isActive ? 'bg-white/10' : ''}`}
          >
            {account}
          </NavLink>
        ) : <div className={accountClass}>{account}</div>}
        <LogoutButton tone="dark" />
      </div>
    </>
  );
}

export default function Sidebar({ open, onOpen, onClose, onNavigate }) {
  return (
    <div className="pointer-events-none fixed inset-0 z-30">
      {/* Clicking outside the open sidebar closes it (dimmed on phones, invisible on desktop). */}
      {open && <div className="pointer-events-auto absolute inset-0 bg-gray-900/50 lg:bg-transparent" onClick={onClose} aria-hidden="true" />}
      {/* Desktop: clicking the collapsed rail (anywhere except a link) expands it; links still navigate directly. */}
      <aside
        onClick={(event) => { if (!open && !event.target.closest('a, button')) onOpen(); }}
        title={open ? undefined : 'Click to expand the menu'}
        id="app-sidebar"
        className={`pointer-events-auto relative flex h-full max-w-full flex-col overflow-y-auto overscroll-contain bg-indigo-900 motion-safe:transition-[width] motion-safe:duration-200 motion-safe:ease-out ${open ? 'w-64 shadow-lg' : 'hidden w-20 cursor-pointer lg:flex'}`}
      >
        <SidebarContent collapsed={!open} onNavigate={onNavigate} />
      </aside>
    </div>
  );
}
