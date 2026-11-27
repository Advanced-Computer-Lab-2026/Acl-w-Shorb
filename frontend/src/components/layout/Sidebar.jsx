import { NavLink } from 'react-router-dom';
import { X } from 'lucide-react';
import useAuth from '../../context/useAuth';
import { navLinksFor } from '../../constants/navigation';
import { PROFILE_ROLES, ROLE_LABELS, ROLES } from '../../constants/roles';
import { STUDENT_TYPES } from '../../constants/student';
import LogoutButton from './LogoutButton';
import './Sidebar.css';

// Skip titles when building the account initials.
const initials = (name = '') => name.split(/\s+/).filter((word) => word && !/^(dr|eng|prof)\.?$/i.test(word))
  .slice(0, 2).map((word) => word[0].toUpperCase()).join('');

function SidebarAccount({ user, onNavigate }) {
  const name = user?.fullName;
  const role = user?.role === ROLES.STUDENT
    ? (user.studentType === STUDENT_TYPES.ADVISING ? 'Advising student' : 'Normal student')
    : ROLE_LABELS[user?.role];
  const identity = (
    <>
      <span className="sidebar-initials" aria-hidden="true" title={name}>{initials(name)}</span>
      <div className="min-w-0">
        <span className="sidebar-name">{name}</span>
        <span className="sidebar-role">{role}</span>
      </div>
    </>
  );

  return (
    <footer className="sidebar-footer">
      {PROFILE_ROLES.includes(user?.role) ? (
        <NavLink to="/profile" onClick={onNavigate} className="sidebar-account sidebar-account-link" aria-label="Open profile" title="Open profile">
          {identity}
        </NavLink>
      ) : (
        <div className="sidebar-account">{identity}</div>
      )}
      <span className="sidebar-footer-divider" aria-hidden="true" />
      <LogoutButton />
    </footer>
  );
}

export default function Sidebar({ open, onOpen, onClose, onNavigate }) {
  const { user } = useAuth();
  const groups = new Map();
  for (const link of navLinksFor(user)) {
    if (link.to.endsWith('/notifications')) continue;
    if (!groups.has(link.group)) groups.set(link.group, []);
    groups.get(link.group).push(link);
  }

  return (
    <>
      {open && <div className="fixed inset-0 z-30" onClick={onClose} aria-hidden="true" />}
      <aside
        id="app-sidebar"
        className={`app-sidebar fixed inset-y-0 left-0 z-40 flex flex-col ${open ? 'is-open' : 'is-collapsed'}`}
        onClick={(event) => {
          if (!open && !event.target.closest('a, button')) onOpen();
        }}
      >
        <div className="sidebar-brand">
          <svg className="sidebar-mark" viewBox="0 0 48 48" fill="none" aria-hidden="true">
            <path d="M36 12a17 17 0 1 0 0 24" stroke="currentColor" strokeWidth="2.8" />
            <path d="m24 24 15-13-7 18z" fill="currentColor" />
            <path d="M24 4v5M24 39v5" stroke="currentColor" strokeWidth="1" />
          </svg>
          <div className="sidebar-brand-text">
            <span>GUC Compass</span>
            <small>University portal</small>
          </div>
          {open && (
            <button type="button" className="sidebar-close" onClick={onClose} aria-label="Close navigation">
              <X size={18} aria-hidden="true" />
            </button>
          )}
        </div>

        <nav className="sidebar-navigation" aria-label="Main navigation">
          {[...groups].map(([group, links]) => (
            <div key={group} className="sidebar-group">
              <h2 className="sidebar-group-title">{group}</h2>
              <ul>
                {links.map(({ to, label, icon: Icon, end }) => (
                  <li key={to}>
                    <NavLink to={to} end={end} className="sidebar-link" onClick={onNavigate} title={label} aria-label={label}>
                      <Icon aria-hidden="true" />
                      <span>{label}</span>
                    </NavLink>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>

        <SidebarAccount user={user} onNavigate={onNavigate} />
      </aside>
    </>
  );
}
