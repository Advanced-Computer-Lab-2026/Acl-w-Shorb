// White top bar next to the sidebar: the menu button (phones only) and the notification bell (Reqs 50-52).
// The bell shows a red badge with the number of unread notifications. The count comes from the shared
// notifications hook, which also plays the arrival sound and feeds the pop-ups, so it is used only here.
// The signed-in user and Log out live at the bottom of the sidebar.
import { Link } from 'react-router-dom';
import { Bell, Menu } from 'lucide-react';
import useAuth from '../../context/useAuth';
import useUnreadNotificationCount from '../../hooks/useUnreadNotificationCount';
import { ROLES } from '../../constants/roles';

export default function TopNav({ menuOpen, menuButtonRef, onOpenMenu }) {
  const { user } = useAuth();
  const unread = useUnreadNotificationCount(user?._id) || 0;
  const badge = unread > 99 ? '99+' : String(unread);
  const notificationsPath = user?.role === ROLES.STUDENT ? '/student/notifications' : '/notifications';

  return (
    <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-gray-200 bg-white px-4 sm:px-6">
      <button
        ref={menuButtonRef}
        type="button"
        onClick={onOpenMenu}
        aria-controls="app-sidebar"
        aria-expanded={menuOpen}
        aria-label="Open menu"
        className="grid size-10 place-items-center rounded-lg text-gray-600 transition-colors hover:bg-gray-100 hover:text-gray-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500 lg:hidden"
      >
        <Menu className="size-5" aria-hidden="true" />
      </button>

      <Link
        to={notificationsPath}
        aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
        title="Notifications"
        className="relative ml-auto grid size-10 place-items-center rounded-lg text-gray-600 transition-colors hover:bg-gray-100 hover:text-gray-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500"
      >
        <Bell className="size-5" aria-hidden="true" />
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-red-600 px-1 text-[11px] font-bold leading-none text-white ring-2 ring-white">
            {badge}
          </span>
        )}
      </Link>
    </header>
  );
}
