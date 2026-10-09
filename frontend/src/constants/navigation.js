// Sidebar links for each role. To add a page to a role's sidebar, add one line here.
import {
  ArrowLeftRight,
  BookOpen,
  CalendarClock,
  CalendarDays,
  CalendarRange,
  LayoutDashboard,
  LayoutTemplate,
  UsersRound,
  WalletCards,
} from 'lucide-react';
import { ROLES } from './roles';

export const NAV_LINKS = Object.freeze({
  [ROLES.ADMINISTRATOR]: [
    { to: '/admin/courses', label: 'Course Catalogue', icon: BookOpen, end: true },
    { to: '/admin/terms', label: 'Academic Terms', icon: CalendarClock, end: true },
    { to: '/admin/offerings', label: 'Course Offerings', icon: CalendarRange, end: true },
    { to: '/students', label: 'Student Management', icon: UsersRound, end: false },
  ],
  [ROLES.STUDENT]: [
    { to: '/student', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/student/schedule', label: 'My Schedule', icon: CalendarDays, end: true },
    { to: '/student/scheduling-preferences', label: 'Scheduling Preferences', icon: CalendarRange, end: true },
    { to: '/student/schedule/swap', label: 'Schedule Swap', icon: ArrowLeftRight, end: true },
    { to: '/student/academic-history', label: 'Academic History', icon: BookOpen, end: true },
    { to: '/student/transaction-history', label: 'Transaction History', icon: WalletCards, end: true },
  ],
  [ROLES.ADVISOR]: [
    { to: '/advisor', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/students', label: 'Advising Students', icon: UsersRound, end: false },
    { to: '/advisor/academic-history', label: 'Academic History', icon: BookOpen, end: true },
  ],
  [ROLES.COORDINATOR]: [
    { to: '/coordinator', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/students', label: 'Student Management', icon: UsersRound, end: false },
    { to: '/coordinator/templates', label: 'Schedule Templates', icon: LayoutTemplate, end: false },
  ],
});

export const navLinksFor = (user) => {
  const links = NAV_LINKS[user?.role] || [];
  if (user?.role !== ROLES.STUDENT || user?.studentType === 'advising') return links;

  return links.filter((link) => link.to !== '/student/scheduling-preferences');
};
