import { Suspense, useState } from 'react';
import { Outlet, useLocation, useMatch } from 'react-router-dom';
import Slingshot from './Slingshot';
import './AuthPageLayout.css';

function Clouds() {
  const [clouds] = useState(() => [6, 18, 30].map((top, index) => {
    const duration = 90 + Math.random() * 70;
    const phase = [0.22, 0.78, 0.46][index] + Math.random() * 0.08;
    return {
      top: `${top}%`,
      '--cloud-width': `${9 + Math.random() * 11}%`,
      animationDuration: `${duration}s`,
      animationDelay: `-${duration * phase}s`,
    };
  }));
  return (
    <div className="auth-clouds" aria-hidden="true">
      {clouds.map((style) => (
        <div key={style.top} className="auth-cloud" style={style}>
          <svg viewBox="0 0 120 48" focusable="false">
            <path d="M19 40 C4 40 4 20 18 18 Q22 17 26 19 C28 1 52 -2 61 14 C72 5 88 11 91 23 C108 17 120 38 105 40 Q66 44 19 40 Z"
              fill="white" stroke="#cbd7e4" strokeWidth="1.4" />
          </svg>
        </div>
      ))}
    </div>
  );
}

export default function AuthPageLayout() {
  const { state } = useLocation();
  const isLogin = Boolean(useMatch('/login'));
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
        <div className="auth-scene"><Clouds /><Slingshot tapToSpawn={isLogin} /></div>
      </div>
    </main>
  );
}
