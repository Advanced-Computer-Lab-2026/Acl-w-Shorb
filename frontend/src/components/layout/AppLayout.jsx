// Shell for every logged-in area: sidebar + top bar, with the current page rendered in <Outlet />.
// Use it as the element of a parent route, e.g. <Route path="/admin" element={<AppLayout />}>.
import { useEffect, useRef, useState } from 'react';
import { Outlet } from 'react-router-dom';
import Sidebar from './Sidebar';
import TopNav from './TopNav';
import NotificationPopups from '../NotificationPopups';

export default function AppLayout({ children }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButtonRef = useRef(null);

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
    <div className="min-h-screen bg-gray-50">
      <div className="sticky top-0 z-30">
        <TopNav
          menuOpen={menuOpen}
          menuButtonRef={menuButtonRef}
          onToggleMenu={() => setMenuOpen((open) => !open)}
        />
        <Sidebar
          open={menuOpen}
          onClose={() => setMenuOpen(false)}
          onNavigate={() => {
            if (menuOpen && !window.matchMedia('(min-width: 1024px)').matches) {
              setMenuOpen(false);
              menuButtonRef.current?.focus();
            }
          }}
        />
      </div>
      <div className="lg:pl-20">
        <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
          {children || <Outlet />}
        </main>
      </div>
      <NotificationPopups />
    </div>
  );
}
