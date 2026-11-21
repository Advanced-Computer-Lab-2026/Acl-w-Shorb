// Shell for every logged-in area: sidebar + top bar, with the current page rendered in <Outlet />.
// Use it as the element of a parent route, e.g. <Route path="/admin" element={<AppLayout />}>.
import { useEffect, useState } from 'react';
import { Outlet } from 'react-router-dom';
import Sidebar from './Sidebar';
import TopNav from './TopNav';
import NotificationPopups from '../NotificationPopups';

export default function AppLayout({ children }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [sidebarExpanded, setSidebarExpanded] = useState(false);

  // While the menu is open on small screens: Esc closes it and the page behind can't scroll.
  // Widening to desktop size (Tailwind lg = 1024px, where the drawer hides) also closes it.
  useEffect(() => {
    if (!menuOpen) return undefined;
    const close = () => setMenuOpen(false);
    const onKeyDown = (e) => { if (e.key === 'Escape') close(); };
    const desktop = window.matchMedia('(min-width: 1024px)');
    window.addEventListener('keydown', onKeyDown);
    desktop.addEventListener('change', close);
    document.body.style.overflow = 'hidden'; // stop the page scrolling behind the open menu
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      desktop.removeEventListener('change', close);
      document.body.style.overflow = '';
    };
  }, [menuOpen]);

  return (
    <div className="min-h-screen bg-gray-50">
      <Sidebar
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        expanded={sidebarExpanded}
        onExpand={() => setSidebarExpanded(true)}
        onCollapse={() => setSidebarExpanded(false)}
      />
      <div className={`transition-[padding-left] duration-200 ease-out ${sidebarExpanded ? 'lg:pl-64' : 'lg:pl-20'}`}>
        <TopNav onOpenMenu={() => setMenuOpen(true)} />
        <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
          {children || <Outlet />}
        </main>
      </div>
      <NotificationPopups />
    </div>
  );
}
