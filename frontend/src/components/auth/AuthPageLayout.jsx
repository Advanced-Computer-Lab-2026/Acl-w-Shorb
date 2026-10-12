import { ArrowUpRight, CalendarDays, Check, GraduationCap } from 'lucide-react';
import './auth.css';

export function AuthPanel({ children, ...props }) {
  return (
    <section className="auth-panel w-full max-w-md justify-self-end rounded-[1.75rem] border p-10 auth-compact:justify-self-center auth-small:rounded-3xl auth-small:px-[1.4rem] auth-small:pt-7 auth-small:pb-5" {...props}>
      {children}
    </section>
  );
}

export function AuthHeading({ icon: Icon, id, title, children, headingRef, focusable = false, success = false, className = '' }) {
  return (
    <div className={className}>
      <span className={`mb-6 grid h-12 w-12 place-items-center rounded-2xl auth-small:mb-5 ${success ? 'bg-auth-success-surface text-auth-success' : 'bg-auth-mark-surface text-auth-mark'}`}>
        <Icon size={23} strokeWidth={1.6} aria-hidden="true" />
      </span>
      <h2 id={id} ref={headingRef} tabIndex={focusable ? -1 : undefined} className={`text-auth-title font-auth-heading auth-small:text-auth-title-small ${focusable ? 'focus:outline-none' : ''}`}>{title}</h2>
      <p className="mt-[.65rem] text-sm leading-[1.6] text-auth-muted [overflow-wrap:anywhere]">{children}</p>
    </div>
  );
}

export default function AuthPageLayout({ children }) {
  return (
    <div className="auth-page flex flex-col px-[clamp(1.25rem,5vw,5.5rem)] font-auth text-auth-ink antialiased auth-small:px-5">
      <header className="mx-auto flex min-h-[7.25rem] w-full max-w-[86rem] items-center justify-between gap-4 auth-compact:min-h-[5.5rem]">
        <div className="flex items-center gap-3" aria-label="GUC Academic Portal">
          <span className="auth-brand-mark grid size-[2.65rem] place-items-center rounded-[.85rem] bg-auth-brand text-white auth-small:size-[2.4rem]"><GraduationCap className="size-[1.55rem]" strokeWidth={1.6} aria-hidden="true" /></span>
          <span className="text-auth-brand-name font-bold auth-small:text-auth-brand-small">
            GUC <span className="ml-[.85rem] inline-block border-l border-auth-brand-divider pl-[.85rem] text-auth-label font-medium tracking-[.005em] text-auth-muted auth-small:ml-0 auth-small:mt-[.1rem] auth-small:block auth-small:border-0 auth-small:p-0 auth-small:text-auth-small">Academic Portal</span>
          </span>
        </div>
        <a className="inline-flex min-h-11 items-center gap-[.45rem] text-auth-label font-medium text-auth-support" href="mailto:coordinator@guc.edu.eg">
          Need help? <ArrowUpRight size={15} aria-hidden="true" />
        </a>
      </header>

      <main className="mx-auto mt-8 mb-16 grid w-full max-w-[68rem] flex-1 grid-cols-2 items-center gap-[clamp(3rem,8vw,9rem)] auth-compact:mt-7 auth-compact:mb-12 auth-compact:max-w-md auth-compact:grid-cols-1 auth-compact:gap-8">
        <section className="pb-5 auth-compact:p-0 auth-compact:text-center" aria-labelledby="login-intro-title">
          <div className="auth-art" aria-hidden="true">
            <div className="auth-orbit auth-orbit-outer" />
            <div className="auth-orbit auth-orbit-inner" />
            <div className="auth-calendar"><CalendarDays strokeWidth={1.25} /></div>
            <span className="auth-art-check"><Check strokeWidth={2.5} /></span>
            <span className="auth-art-dot" />
          </div>
          <p className="mb-5 text-auth-caption font-auth-heading tracking-[.16em] text-auth-eyebrow auth-compact:hidden">YOUR UNIVERSITY. CONNECTED.</p>
          <h1 id="login-intro-title" className="text-auth-hero font-auth-heading auth-compact:text-auth-hero-compact">Your next chapter.<br /><span className="text-auth-subtitle">All in one place.</span></h1>
          <p className="mt-6 max-w-[26rem] text-auth-body leading-[1.8] text-auth-muted auth-compact:hidden">A little more clarity for your university day.<br /> Your courses, schedule, and academic journey, together.</p>
          <div className="mt-[2.3rem] flex items-center gap-2 text-xs font-medium leading-normal text-auth-audience auth-compact:hidden"><span className="h-1.5 w-1.5 rounded-full bg-auth-dot" />For students, faculty, and staff</div>
        </section>

        {children}
      </main>

      <footer className="mx-auto flex w-full max-w-[86rem] items-center justify-between gap-4 pt-6 pb-8 text-auth-caption tracking-[.015em] text-auth-footer auth-compact:text-auth-small auth-small:flex-col auth-small:gap-[.4rem] auth-small:pb-[max(1.5rem,env(safe-area-inset-bottom))] auth-small:text-center"><span>German University in Cairo</span><span>Your academic journey starts here.</span></footer>
    </div>
  );
}
