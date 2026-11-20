// Sidebar links for each role. To add a page to a role's sidebar, add one line here.
// studentType (optional) shows a student link only to normal or only to advising students.
import {
  ArrowLeftRight,
  Bell,
  BookOpen,
  CalendarCheck,
  CalendarClock,
  ClipboardCheck,
  CalendarDays,
  CalendarRange,
  GraduationCap,
  LayoutDashboard,
  LayoutTemplate,
  ListX,
  Repeat,
  ReceiptText,
  UserCog,
  UserRound,
  UserCheck,
  UsersRound,
  WalletCards,
  History,
} from 'lucide-react';
import { ROLES } from './roles';
import { STUDENT_TYPES } from './student';

// Every role gets these at the bottom of its sidebar (Req 4, 5).
const COMMON_LINKS = [
  { to: '/profile', label: 'Profile', icon: UserRound, end: true },
  { to: '/notifications', label: 'Notifications', icon: Bell, end: true },
];

export const NAV_LINKS = Object.freeze({
  [ROLES.ADMINISTRATOR]: [
    { to: '/admin', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/admin/courses', label: 'Course Catalogue', icon: BookOpen, end: true },
    { to: '/admin/terms', label: 'Academic Terms', icon: CalendarClock, end: true },
    { to: '/admin/offerings', label: 'Course Offerings', icon: CalendarRange, end: true },
    { to: '/students', label: 'Student Management', icon: UsersRound, end: false },
    { to: '/admin/users', label: 'User Accounts', icon: UserCog, end: true },
    { to: '/financial-records', label: 'Financial Records', icon: ReceiptText, end: true },
    { to: '/schedule-activity', label: 'Schedule Activity', icon: History, end: true },
    ...COMMON_LINKS,
  ],
  [ROLES.STUDENT]: [
    { to: '/student', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/student/schedule', label: 'My Schedule', icon: CalendarDays, end: true },
    { to: '/student/calendar', label: 'Calendar Sync', icon: CalendarCheck, end: true },
    { to: '/student/scheduling-preferences', label: 'Scheduling Preferences', icon: CalendarRange, end: true, studentType: STUDENT_TYPES.ADVISING },
    { to: '/student/slot-changes/new', label: 'Slot-change Requests', icon: CalendarClock, end: true, studentType: STUDENT_TYPES.ADVISING },
    { to: '/student/schedule/swap', label: 'Schedule Swap', icon: ArrowLeftRight, end: true, studentType: STUDENT_TYPES.NORMAL },
    { to: '/student/swaps', label: 'Swap Requests', icon: Repeat, end: true, studentType: STUDENT_TYPES.NORMAL },
    { to: '/student/academic-history', label: 'Academic History', icon: BookOpen, end: true },
    { to: '/student/transaction-history', label: 'Transaction History', icon: WalletCards, end: true, studentType: STUDENT_TYPES.ADVISING },
    { to: '/student/extra-hours', label: 'Extra Hours', icon: ReceiptText, end: false, studentType: STUDENT_TYPES.ADVISING },
    { to: '/extra-hours', label: 'Extra-hours Requests', icon: BookOpen, end: false, studentType: STUDENT_TYPES.ADVISING },
    { to: '/student/exit-exams', label: 'Exit Exam Requests', icon: ClipboardCheck, end: true, studentType: STUDENT_TYPES.ADVISING },
    ...COMMON_LINKS.map((link) => link.to === '/notifications' ? { ...link, to: '/student/notifications' } : link),
    { to: '/student/graduation-plan', label: 'Graduation Plan', icon: GraduationCap, end: true, studentType: STUDENT_TYPES.ADVISING },
    ...COMMON_LINKS,
  ],
  [ROLES.ADVISOR]: [
    { to: '/slot-change-requests', label: 'Slot-change Requests', icon: CalendarClock, end: false },
    { to: '/advisor', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/extra-hours', label: 'Extra-hours Requests', icon: BookOpen, end: false },
    { to: '/students', label: 'Advising Students', icon: UsersRound, end: false },
    { to: '/advisor/graduation-plans', label: 'Graduation Plans', icon: GraduationCap, end: false },
    ...COMMON_LINKS,
  ],
  [ROLES.COORDINATOR]: [
    { to: '/slot-change-requests', label: 'Slot-change Requests', icon: CalendarClock, end: false },
    { to: '/coordinator', label: 'Pending Work', icon: LayoutDashboard, end: true },
    { to: '/students', label: 'Student Management', icon: UsersRound, end: false },
    { to: '/coordinator/mandatory-removal-requests', label: 'Mandatory Removals', icon: ListX, end: false },
    { to: '/coordinator/advisors', label: 'Advisor Management', icon: UserCheck, end: true },
    { to: '/extra-hours', label: 'Extra-hours Requests', icon: BookOpen, end: false },
    { to: '/coordinator/exit-exams', label: 'Exit Exam Requests', icon: ClipboardCheck, end: true },
    { to: '/coordinator/graduation-plans', label: 'Graduation Plans', icon: GraduationCap, end: false },
    { to: '/coordinator/templates', label: 'Schedule Templates', icon: LayoutTemplate, end: false },
    { to: '/financial-records', label: 'Financial Records', icon: ReceiptText, end: true },
    { to: '/schedule-activity', label: 'Schedule Activity', icon: History, end: true },
    ...COMMON_LINKS,
  ],
});

export const navLinksFor = (user) => {
  const links = NAV_LINKS[user?.role] || [];
  if (user?.role !== ROLES.STUDENT) return links;

  return links.filter((link) => !link.studentType || link.studentType === user.studentType);
};
