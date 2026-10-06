// Left navigation for every logged-in area. Links come from constants/navigation.js.
// Always visible on large screens; on small screens it slides in when `open` is true.
import { NavLink } from 'react-router-dom';
import { GraduationCap, X } from 'lucide-react';
import useAuth from '../../context/useAuth';
import { navLinksFor } from '../../constants/navigation';

function SidebarContent({ onNavigate, onClose }) {
  const { user } = useAuth();
  const links = navLinksFor(user);

  return (
    <div className="flex h-full flex-col bg-indigo-900">
      <div className="flex items-center justify-between gap-3 px-5 py-5">
        <div className="flex items-center gap-3">
          <div className="bg-white/10 p-2 rounded-xl">
            <GraduationCap className="w-6 h-6 text-white" />
          </div>
          <span className="text-lg font-bold text-white">GUC Portal</span>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            autoFocus // drawer just opened: move keyboard focus into it
            aria-label="Close menu"
            className="p-2 rounded-lg text-indigo-200 hover:bg-white/10 hover:text-white transition-colors lg:hidden"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      <nav className="flex-1 space-y-1 px-3 py-2" aria-label="Main">
        {links.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            onClick={onNavigate}
            className={({ isActive }) => `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300 ${
              isActive ? 'bg-white/10 text-white' : 'text-indigo-200 hover:bg-white/5 hover:text-white'
            }`}
          >
            <Icon className="w-5 h-5" />
            {label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

export default function Sidebar({ open, onClose }) {
  return (
    <>
      {/* Large screens: fixed column */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:block lg:w-64">
        <SidebarContent />
      </aside>

      {/* Small screens: drawer over the page */}
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="absolute inset-0 bg-gray-900/50 animate-fade-in" onClick={onClose} />
          <aside className="relative h-full w-64 animate-step-in">
            <SidebarContent onNavigate={onClose} onClose={onClose} />
          </aside>
        </div>
      )}
    </>
  );
}
