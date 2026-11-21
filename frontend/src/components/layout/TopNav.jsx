// White top bar next to the sidebar: the menu button (phones only) and the notification bell (Reqs 50-52).
// The bell shows a red badge with the number of unread notifications and opens the notifications page.
import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Bell, Menu } from 'lucide-react';
import { listMyNotifications } from '../../api/notificationApi';

const UNREAD_LIMIT = 100; // the badge shows "99+" past this
const REFRESH_MS = 30_000;

function useUnreadCount() {
  const { pathname } = useLocation();
  const [count, setCount] = useState(0);

  // Re-count on every page change (e.g. after reading them on the notifications page) and every 30 seconds.
  useEffect(() => {
    let active = true;
    const load = () => listMyNotifications({ unreadOnly: true, limit: UNREAD_LIMIT })
      .then((data) => { if (active) setCount((data.notifications || []).length); })
      .catch(() => {}); // the badge is a hint; a failed count must not break the page
    load();
    const id = setInterval(load, REFRESH_MS);
    return () => { active = false; clearInterval(id); };
  }, [pathname]);

  return count;
}

export default function TopNav({ menuOpen, menuButtonRef, onOpenMenu }) {
  const unread = useUnreadCount();
  const badge = unread > 99 ? '99+' : String(unread);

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
        to="/notifications"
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
