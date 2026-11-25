import { Suspense } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import Slingshot from './Slingshot';
import './AuthPageLayout.css';

export default function AuthPageLayout() {
  const { state } = useLocation();
  const animation = state?.animateEntry ? ' animate-auth-in motion-reduce:animate-none' : '';
  return (
    <main className="auth-shell">
      <header className="auth-masthead">
        <span className="auth-wordmark">GUC</span>
        <span>German University in Cairo</span>
      </header>
      <div className="auth-layout">
        <section className={`auth-form${animation}`}>
          <Suspense fallback={<p className="auth-description" role="status">Loading…</p>}>
            <Outlet />
          </Suspense>
        </section>
        <div className="auth-scene"><Slingshot /></div>
      </div>
    </main>
  );
}
