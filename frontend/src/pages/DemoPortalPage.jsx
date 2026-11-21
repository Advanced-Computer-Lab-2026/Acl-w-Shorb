import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  FileText,
  GraduationCap,
  X,
} from 'lucide-react';
import './demo.css';
import AdvisorWorkspace from '../AdvisorWorkspace';
import CoordinatorDashboard from '../CoordinatorDashboard';
import StudentDashboard from '../StudentDashboard';

const ROLES = [
  { id: 'advising', label: 'Advising' },
  { id: 'normal', label: 'Normal' },
  { id: 'advisor', label: 'Advisor' },
  { id: 'coordinator', label: 'Coordinator' },
  { id: 'administrator', label: 'Admin' },
];

function StatusPill({ children, tone = 'neutral' }) {
  return <span className={`demo-status demo-status--${tone}`}>{children}</span>;
}

function Button({ children, variant = 'secondary', icon: Icon, className = '', type = 'button', ...props }) {
  return (
    <button type={type} className={`demo-button demo-button--${variant} ${className}`} {...props}>
      {Icon && <Icon aria-hidden="true" size={16} />}
      {children}
    </button>
  );
}

function PageHeading({ title, children, actions }) {
  return (
    <div className="demo-page-heading">
      <div>
        <h1>{title}</h1>
        {children && <p>{children}</p>}
      </div>
      {actions && <div className="demo-heading-actions">{actions}</div>}
    </div>
  );
}

function AdministratorWorkspace({ notify }) {
  return (
    <>
      <PageHeading title="Academic operations">Manage the academic records and course offerings used by GUC students.</PageHeading>
      <section className="demo-kpi-grid demo-admin-kpis" aria-label="Academic operations summary">
        <article><span>Active course offerings</span><strong>248</strong><small>Fall 2026 term</small></article>
        <article><span>Academic terms</span><strong>3</strong><small>Current and upcoming</small></article>
        <article><span>Advisor accounts</span><strong>42</strong><small>38 active</small></article>
        <article><span>Account reviews</span><strong>6</strong><small>Access changes requested</small></article>
      </section>
      <section className="demo-admin-content">
        <div className="demo-directory-heading"><div><h2>Academic term setup</h2><p>Course catalogue and account access for the current term.</p></div><Button variant="primary" onClick={() => notify('Demo only — no course offering was created.')}>Create course offering</Button></div>
        <div className="demo-admin-terms">
          <article><div><CalendarDays size={18} /><StatusPill tone="success">Active</StatusPill></div><h3>Fall 2026</h3><p>Registration closes 28 August 2026</p><strong>248 course offerings</strong><Button variant="link" onClick={() => notify('Fall 2026 course catalogue opened in demo.')}>View course catalogue <ArrowRight size={14} /></Button></article>
          <article><div><CalendarDays size={18} /><StatusPill>Upcoming</StatusPill></div><h3>Spring 2027</h3><p>Registration opens 10 January 2027</p><strong>Draft term configuration</strong><Button variant="link" onClick={() => notify('Spring 2027 term settings opened in demo.')}>Review term settings <ArrowRight size={14} /></Button></article>
        </div>
        <div className="demo-admin-access"><div><div className="demo-admin-access-icon"><GraduationCap size={19} /></div><div><h3>Account access</h3><p>Review student, advisor, and staff account access.</p></div></div><Button onClick={() => notify('Demo account directory opened.')}>Manage accounts <ArrowRight size={15} /></Button></div>
      </section>
    </>
  );
}

export default function DemoPortalPage() {
  const [role, setRole] = useState('advising');
  const [notice, setNotice] = useState('');
  const noticeTimer = useRef(null);

  useEffect(() => () => window.clearTimeout(noticeTimer.current), []);

  const notify = (message) => {
    setNotice(message);
    window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setNotice(''), 4000);
  };

  const roleLabel = ROLES.find((item) => item.id === role)?.label || 'Advising Student';

  return (
    <div className="demo-portal">
      <header className="demo-topbar">
        <a className="demo-brand" href="/demo" aria-label="GUC Portal demo home">
          <strong>GUC Portal</strong>
        </a>
        <div className="demo-role-switcher">
          <span className="demo-role-label">Demo role</span>
          <div className="demo-role-buttons" role="group" aria-label="Switch demo role">
            {ROLES.map((item) => <button type="button" key={item.id} aria-pressed={role === item.id} onClick={() => { setRole(item.id); setNotice(''); }}>{item.label}</button>)}
          </div>
          <label className="demo-role-mobile">
            <span className="demo-sr-only">Demo role</span>
            <select value={role} onChange={(event) => { setRole(event.target.value); setNotice(''); }}>{ROLES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select>
            <ChevronDown size={15} aria-hidden="true" />
          </label>
        </div>
      </header>

      <main className={`demo-main${role === 'advisor' ? ' demo-main--advisor' : ''}`}>
        {!['advising', 'normal'].includes(role) && (
          <div className="demo-role-context"><span>{roleLabel}</span><span>Illustrative records · Changes are not saved</span></div>
        )}
        {role === 'advising' && <StudentDashboard notify={notify} />}
        {role === 'normal' && <StudentDashboard normal notify={notify} />}
        {role === 'advisor' && <AdvisorWorkspace notify={notify} />}
        {role === 'coordinator' && <CoordinatorDashboard notify={notify} />}
        {role === 'administrator' && <AdministratorWorkspace notify={notify} />}
        <footer className="demo-footer"><span>GUC Academic Advising &amp; Scheduling Portal</span><span>Demo preview · No live records changed</span></footer>
      </main>

      {notice && <div className="demo-toast" role="status"><CheckCircle2 size={17} />{notice}<button type="button" aria-label="Dismiss message" onClick={() => setNotice('')}><X size={15} /></button></div>}
      <div className="demo-print-note"><FileText size={14} />GUC Academic Advising &amp; Scheduling Portal · {roleLabel}</div>
    </div>
  );
}
