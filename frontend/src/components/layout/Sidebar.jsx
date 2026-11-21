// Left navigation for every logged-in area. Links come from constants/navigation.js.
// The compact desktop rail expands over the page when the menu is opened.
import { NavLink } from 'react-router-dom';
import { GraduationCap, BookOpen, ChevronDown, ChevronUp, Loader2 } from 'lucide-react';
import useAuth from '../../context/useAuth';
import { navLinksFor } from '../../constants/navigation';
import { courseApi } from '../../api/courseApi';
import { useState, useEffect } from 'react';
import { ROLES } from '../../constants/roles';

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

function SidebarContent({ onNavigate, collapsed }) {
  const { user } = useAuth();
  const links = navLinksFor(user).filter((link) => !link.to.endsWith('/notifications'));

  return (
    <>
      <div className={`flex items-center gap-3 px-5 py-5 ${collapsed ? 'lg:justify-center lg:px-3' : ''}`}>
        <div className="rounded-xl bg-white/10 p-2">
          <GraduationCap className="h-6 w-6 text-white" />
        </div>
        <span className={`text-lg font-bold text-white ${collapsed ? 'lg:hidden' : ''}`}>GUC Portal</span>
      </div>

      <nav className="space-y-1 px-3 py-2" aria-label="Main">
        {links.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            onClick={onNavigate}
            title={collapsed ? label : undefined}
            aria-label={label}
            className={({ isActive }) => `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300 ${collapsed ? 'lg:justify-center lg:px-2' : ''} ${
              isActive ? 'bg-white/10 text-white' : 'text-indigo-200 hover:bg-white/5 hover:text-white'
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
    </>
  );
}

export default function Sidebar({ open, onClose, onNavigate }) {
  return (
    <div className="pointer-events-none absolute inset-x-0 top-full h-[calc(100dvh-100%)]">
      {open && <div className="pointer-events-auto absolute inset-0 bg-gray-900/50 lg:hidden" onClick={onClose} aria-hidden="true" />}
      <aside
        id="app-sidebar"
        className={`pointer-events-auto relative h-full max-w-full overflow-y-auto overscroll-contain bg-indigo-900 motion-safe:transition-[width] motion-safe:duration-200 motion-safe:ease-out ${open ? 'w-64 shadow-lg' : 'hidden w-20 lg:block'}`}
      >
        <SidebarContent collapsed={!open} onNavigate={onNavigate} />
      </aside>
    </div>
  );
}
