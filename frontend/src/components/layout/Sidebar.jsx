// Left navigation for every logged-in area. Links come from constants/navigation.js.
// Full-height navy rail on desktop that expands over the page when clicked; a drawer on phones.
// The signed-in user and Log out sit at the bottom (there is no top bar).
import { NavLink } from 'react-router-dom';
import { GraduationCap, BookOpen, ChevronDown, ChevronUp, Loader2 } from 'lucide-react';
import useAuth from '../../context/useAuth';
import { navLinksFor } from '../../constants/navigation';
import { courseApi } from '../../api/courseApi';
import { useState, useEffect } from 'react';
import { ROLES, ROLE_LABELS } from '../../constants/roles';
import LogoutButton from './LogoutButton';

function RegisteredCoursesSection({ userId, collapsed, onNavigate }) {
  const [isOpen, setIsOpen] = useState(false);
  const [data, setData] = useState({ courses: [], totalCreditHours: 0 });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (isOpen && userId) {
      courseApi.getCurrentCourses(userId)
        .then(res => {
          setData(res);
          setError(null);
        })
        .catch(err => {
          setError('Failed to load courses');
          console.error(err);
        })
        .finally(() => setLoading(false));
    }
  }, [isOpen, userId]);

  return (
    <div className="mt-4 pt-4 border-t border-indigo-800">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300 text-indigo-200 hover:bg-white/5 hover:text-white ${collapsed ? 'lg:justify-center lg:px-2' : ''}`}
      >
        <BookOpen className="w-5 h-5" />
        <span className={collapsed ? 'lg:sr-only' : ''}>Registered Courses</span>
        {!collapsed && (
          <span className="ml-auto">
            {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </span>
        )}
      </button>

      {isOpen && !collapsed && (
        <div className="mt-2 space-y-1 px-3">
          {loading ? (
            <div className="flex items-center gap-2 py-2 text-xs text-indigo-300">
              <Loader2 className="w-3 h-3 animate-spin" />
              <span>Loading...</span>
            </div>
          ) : error ? (
            <div className="py-2 text-xs text-red-300">{error}</div>
          ) : (
            <>
              <div className="px-3 py-1 text-[10px] uppercase tracking-wider text-indigo-400 font-bold">
                Total Credits: {data.totalCreditHours}
              </div>
              <div className="space-y-1">
                {data.courses.map((course) => (
                  <NavLink
                    key={course._id}
                    to={`/courses/${course.term}/${course.course}`}
                    onClick={onNavigate}
                    className={({ isActive }) => `flex items-center gap-3 rounded-lg px-3 py-2 text-xs transition-colors ${
                      isActive ? 'bg-white/10 text-white' : 'text-indigo-300 hover:bg-white/5 hover:text-white'
                    }`}
                  >
                    {course.courseCode}
                  </NavLink>
                ))}
                {data.courses.length === 0 && (
                  <div className="px-3 py-2 text-xs text-indigo-400 italic">No courses registered</div>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

// "Dr. Tarek Samir" -> "TS" (titles like Dr./Eng. are skipped).
const initials = (name = '') => name.split(/\s+/).filter((w) => w && !/^(dr|eng|prof)\.?$/i.test(w)).slice(0, 2).map((w) => w[0].toUpperCase()).join('');

function SidebarContent({ onNavigate, collapsed }) {
  const { user } = useAuth();
  const links = navLinksFor(user).filter((link) => !link.to.endsWith('/notifications'));

  return (
    <>
      <div className={`flex h-14 shrink-0 items-center gap-3 border-b border-white/10 px-5 ${collapsed ? 'lg:justify-center lg:px-3' : ''}`}>
        <div className="grid size-9 shrink-0 place-items-center bg-white/10">
          <GraduationCap className="h-5 w-5 text-white" />
        </div>
        <span className={`font-serif text-xl font-semibold text-white ${collapsed ? 'lg:hidden' : ''}`}>GUC Portal</span>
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

        {user?.role === ROLES.STUDENT && (
          <RegisteredCoursesSection userId={user._id} collapsed={collapsed} onNavigate={onNavigate} />
        )}
      </nav>

      <div className={`mt-auto flex items-center gap-2 border-t border-white/10 px-3 py-3 ${collapsed ? 'lg:flex-col lg:px-2' : ''}`}>
        {/* The left side (avatar + name) opens the profile; only the icon on the right logs out. */}
        <NavLink
          to="/profile"
          onClick={onNavigate}
          title={collapsed ? `${user?.fullName} · open profile` : 'Open profile'}
          className={({ isActive }) => `flex min-w-0 flex-1 items-center gap-3 p-1.5 transition-colors hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300 ${collapsed ? 'lg:flex-none' : ''} ${isActive ? 'bg-white/10' : ''}`}
        >
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-indigo-500 text-xs font-bold text-white">
            {initials(user?.fullName)}
          </span>
          <span className={`min-w-0 ${collapsed ? 'lg:hidden' : ''}`}>
            <span className="block truncate text-sm font-semibold text-white">{user?.fullName}</span>
            <span className="block text-xs text-indigo-200">{ROLE_LABELS[user?.role]}</span>
          </span>
        </NavLink>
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
