// White top bar next to the sidebar: the menu button (phones only) and the notification bell (Reqs 50-52).
// The signed-in user and Log out live at the bottom of the sidebar.
import { Menu } from 'lucide-react';
import useAuth from '../../context/useAuth';
import { ROLES } from '../../constants/roles';
import NotificationInbox from './NotificationInbox';
import './Wordmark.css';

export default function TopNav({ menuOpen, menuButtonRef, onOpenMenu, unread, ringing, inboxOpen, onOpenInbox, onCloseInbox }) {
  const { user } = useAuth();
  const historyPath = user?.role === ROLES.STUDENT ? '/student/notifications' : '/notifications';

  return (
    <header className="sticky top-0 z-20 flex min-h-[4.5rem] items-center gap-3 border-b border-[#dddcd7] bg-white px-4 sm:px-6">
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

      <span className="app-wordmark">GUC Compass</span>
      <NotificationInbox unread={unread} ringing={ringing} open={inboxOpen}
        onOpen={onOpenInbox} onClose={onCloseInbox} historyPath={historyPath} />
    </header>
  );
}
