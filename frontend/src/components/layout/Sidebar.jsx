// Left navigation for every logged-in area. Links come from constants/navigation.js.
// Always visible on large screens; on small screens it slides in when `open` is true.
import { NavLink } from 'react-router-dom';
import { GraduationCap, X, BookOpen, ChevronDown, ChevronUp, Loader2 } from 'lucide-react';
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
    <div className="mt-4 border-t border-gray-200 pt-4">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-semibold text-gray-600 transition-colors hover:bg-gray-50 hover:text-[#2556AE] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2556AE] ${collapsed ? 'lg:justify-center lg:px-2' : ''}`}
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
            <div className="flex items-center gap-2 py-2 text-xs text-gray-500">
              <Loader2 className="w-3 h-3 animate-spin" />
              <span>Loading...</span>
            </div>
          ) : error ? (
            <div className="py-2 text-xs text-red-700">{error}</div>
          ) : (
            <>
              <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-gray-500">
                Total Credits: {data.totalCreditHours}
              </div>
              <div className="space-y-1">
                {data.courses.map((course) => (
                  <NavLink
                    key={course._id}
                    to={`/courses/${course.term}/${course.course}`}
                    onClick={onNavigate} // closes the mobile menu, like the other links
                    className={({ isActive }) => `flex items-center gap-3 rounded-lg px-3 py-2 text-xs transition-colors ${
                      isActive ? 'bg-[#EBF1FF] text-[#2556AE]' : 'text-gray-600 hover:bg-gray-50 hover:text-[#2556AE]'
                    }`}
                  >
                    {course.courseCode}
                  </NavLink>
                ))}
                {data.courses.length === 0 && (
                  <div className="px-3 py-2 text-xs italic text-gray-500">No courses registered</div>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function SidebarContent({ onNavigate, onClose, collapsed = false }) {
  const { user } = useAuth();
  const links = navLinksFor(user);

  return (
    <div className="flex h-full flex-col border-r border-gray-200 bg-white">
      <div className={`flex items-center gap-3 px-5 py-5 ${collapsed ? 'lg:justify-center lg:px-3' : 'justify-between'}`}>
        <div className="flex items-center gap-3">
          <div className="rounded-lg bg-blue-50 p-2">
            <GraduationCap className="h-6 w-6 text-[#2556AE]" />
          </div>
          <span className={`text-lg font-bold text-gray-900 ${collapsed ? 'lg:hidden' : ''}`}>GUC Portal</span>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            autoFocus
            aria-label="Close menu"
            className="rounded-lg p-2 text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-800 lg:hidden"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      <nav className="flex-1 space-y-1 px-3 py-2" aria-label="Main">
        {links.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            onClick={onNavigate}
            title={collapsed ? label : undefined}
            aria-label={label}
            className={({ isActive }) => `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2556AE] ${collapsed ? 'lg:justify-center lg:px-2' : ''} ${
              isActive ? 'bg-[#EBF1FF] text-[#2556AE]' : 'text-gray-600 hover:bg-gray-50 hover:text-[#2556AE]'
            }`}
          >
            <Icon className="w-5 h-5" />
            <span className={collapsed ? 'lg:sr-only' : ''}>{label}</span>
          </NavLink>
        ))}

        {user?.role === ROLES.STUDENT && (
          <RegisteredCoursesSection userId={user._id} collapsed={collapsed} onNavigate={onNavigate} />
        )}
      </nav>
    </div>
  );
}

export default function Sidebar({ open, onClose, expanded, onExpand, onCollapse }) {
  const collapsed = !expanded;

  return (
    <>
      <aside
        onMouseEnter={onExpand}
        onMouseLeave={(event) => {
          const keyboardFocusedItem = event.currentTarget.querySelector(':focus-visible');
          if (!keyboardFocusedItem) onCollapse();
        }}
        onFocusCapture={onExpand}
        onBlurCapture={(event) => {
          const focusRemainsInside = event.currentTarget.contains(event.relatedTarget);
          const pointerRemainsInside = event.currentTarget.matches(':hover');
          if (!focusRemainsInside && !pointerRemainsInside) onCollapse();
        }}
        className={`hidden overflow-hidden transition-[width] duration-200 ease-out lg:fixed lg:inset-y-0 lg:left-0 lg:block ${collapsed ? 'lg:w-20' : 'lg:w-64'}`}
      >
        <SidebarContent collapsed={collapsed} />
      </aside>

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
