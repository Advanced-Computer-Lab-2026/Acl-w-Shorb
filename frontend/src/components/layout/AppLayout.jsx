// Shell for every logged-in area: the full-height sidebar and, beside it, the white top bar (notification bell),
// with the current page rendered in <Outlet />.
// Use it as the element of a parent route, e.g. <Route path="/admin" element={<AppLayout />}>.
import { useEffect, useRef, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import Sidebar from './Sidebar';
import TopNav from './TopNav';
import NotificationPopups from '../NotificationPopups';
import useAuth from '../../context/useAuth';
import useUnreadNotificationCount from '../../hooks/useUnreadNotificationCount';

export default function AppLayout({ children }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButtonRef = useRef(null);
  const { user, signedInHere } = useAuth();
  const unreadCount = useUnreadNotificationCount(user?._id);
  const unread = unreadCount ?? 0;
  const [greetingRing, setGreetingRing] = useState(null);
  if (signedInHere && unreadCount !== null && greetingRing === null) setGreetingRing(unread > 0);
  if (greetingRing && unread === 0) setGreetingRing(false);
  const { key } = useLocation();
  const [inbox, setInbox] = useState(null);
  if (inbox && inbox.key !== key) setInbox(null);
  const openInbox = (trigger) => setInbox({ key, trigger });
  const closeInbox = (restoreFocus = true) => {
    setInbox(null);
    if (restoreFocus) inbox?.trigger.focus();
  };

  useEffect(() => {
    if (!menuOpen) return undefined;
    const desktop = window.matchMedia('(min-width: 1024px)');
    const previousOverflow = document.body.style.overflow;
    const updateScrollLock = () => {
      document.body.style.overflow = desktop.matches ? previousOverflow : 'hidden';
    };
    const onKeyDown = (event) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      setMenuOpen(false);
      menuButtonRef.current?.focus();
    };

    window.addEventListener('keydown', onKeyDown);
    desktop.addEventListener('change', updateScrollLock);
    updateScrollLock();
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      desktop.removeEventListener('change', updateScrollLock);
      document.body.style.overflow = previousOverflow;
    };
  }, [menuOpen]);

  return (
    <div className="app-layout min-h-screen bg-canvas">
      <Sidebar
        open={menuOpen}
        onOpen={() => setMenuOpen(true)}
        onClose={() => setMenuOpen(false)}
        onNavigate={() => {
          if (menuOpen && !window.matchMedia('(min-width: 1024px)').matches) {
            setMenuOpen(false);
            menuButtonRef.current?.focus();
          }
        }}
      />
      <div className="lg:pl-20">
        <TopNav menuOpen={menuOpen} menuButtonRef={menuButtonRef} onOpenMenu={() => setMenuOpen(true)}
          unread={unread} ringing={greetingRing === true} inboxKey={key} inboxOpen={inbox?.key === key}
          onOpenInbox={openInbox} onCloseInbox={closeInbox} />
        <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
          {children || <Outlet context={{ unread, openInbox }} />}
        </main>
      </div>
      <NotificationPopups />
    </div>
  );
}
