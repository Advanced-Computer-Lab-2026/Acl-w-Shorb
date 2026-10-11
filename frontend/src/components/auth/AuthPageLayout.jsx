import { ArrowUpRight, CalendarDays, Check, GraduationCap } from 'lucide-react';
import '../../pages/LoginPage.css';

export default function AuthPageLayout({ children }) {
  return (
    <div className="login-page">
      <header className="login-header">
        <div className="login-brand" aria-label="GUC Academic Portal">
          <span className="login-brand-mark"><GraduationCap aria-hidden="true" /></span>
          <span className="login-brand-name">GUC <span>Academic Portal</span></span>
        </div>
        <a className="login-support" href="mailto:coordinator@guc.edu.eg">
          Need help? <ArrowUpRight size={15} aria-hidden="true" />
        </a>
      </header>

      <main className="login-main">
        <section className="login-intro" aria-labelledby="login-intro-title">
          <div className="login-art" aria-hidden="true">
            <div className="login-orbit login-orbit-outer" />
            <div className="login-orbit login-orbit-inner" />
            <div className="login-calendar"><CalendarDays strokeWidth={1.25} /></div>
            <span className="login-art-check"><Check strokeWidth={2.5} /></span>
            <span className="login-art-dot" />
          </div>
          <p className="login-eyebrow">YOUR UNIVERSITY. CONNECTED.</p>
          <h1 id="login-intro-title">Your next chapter.<br /><span>All in one place.</span></h1>
          <p className="login-intro-copy">A little more clarity for your university day.<br /> Your courses, schedule, and academic journey, together.</p>
          <div className="login-audience"><span />For students, faculty, and staff</div>
        </section>

        {children}
      </main>

      <footer className="login-footer"><span>German University in Cairo</span><span>Your academic journey starts here.</span></footer>
    </div>
  );
}
