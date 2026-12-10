// White top bar next to the sidebar: the menu button (phones only) and the notification bell (Reqs 50-52).
// The signed-in user and Log out live at the bottom of the sidebar.
import { Menu } from 'lucide-react';
import useAuth from '../../context/useAuth';
import { ROLES } from '../../constants/roles';
import NotificationInbox from './NotificationInbox';
import WhatsAppPanel from './WhatsAppPanel';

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
        aria-label={menuOpen ? 'Collapse navigation' : 'Expand navigation'}
        className="grid size-10 place-items-center rounded border border-[#c7d0df] text-[#121752] transition-colors hover:bg-[#e0e7f3] focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500"
      >
        <Menu className="size-5" aria-hidden="true" />
      </button>

      <div className="relative ml-auto flex items-center gap-2">
        <WhatsAppPanel key={user?._id} inboxOpen={inboxOpen} onOpen={() => onCloseInbox(false)} />
        <NotificationInbox unread={unread} ringing={ringing} open={inboxOpen}
          onOpen={onOpenInbox} onClose={onCloseInbox} historyPath={historyPath} />
      </div>
    </header>
  );
}
