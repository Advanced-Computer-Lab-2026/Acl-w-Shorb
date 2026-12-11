// Sidebar links for each role. To add a page to a role's sidebar, add one line here.
// studentType (optional) shows a student link only to normal or only to advising students.
import {
  Activity,
  ArrowLeftRight,
  BookOpen,
  CalendarDays,
  FileText,
  GraduationCap,
  History,
  IdCard,
  Inbox,
  Layers,
  LayoutDashboard,
  LayoutTemplate,
  Lightbulb,
  ReceiptText,
  SlidersHorizontal,
  Sun,
  UserRound,
  UsersRound,
  WalletCards,
} from 'lucide-react';
import { ROLES } from './roles';
import { STUDENT_TYPES } from './student';

// Profile (Req 4) opens from the user's name at the bottom of the sidebar and notifications (Req 5) from the
// bell in the top bar, so they are not listed here.

export const NAV_LINKS = Object.freeze({
  [ROLES.ADMINISTRATOR]: [
    { to: '/admin', label: 'Dashboard', icon: LayoutDashboard, group: 'Overview', end: true },
    { to: '/admin/courses', label: 'Course Catalogue', icon: BookOpen, group: 'Academic setup', end: true },
    { to: '/admin/terms', label: 'Academic Terms', icon: CalendarDays, group: 'Academic setup', end: true },
    { to: '/admin/offerings', label: 'Course Offerings', icon: Layers, group: 'Academic setup', end: true },
    { to: '/admin/summer', label: 'Summer Courses', icon: Sun, group: 'Academic setup', end: false },
    { to: '/bachelor', label: 'Bachelor Topics', icon: Lightbulb, group: 'Academic setup', end: false },
    { to: '/students', label: 'Student Management', icon: UsersRound, group: 'Management', end: false },
    { to: '/admin/users', label: 'User Accounts', icon: IdCard, group: 'Management', end: true },
    { to: '/financial-records', label: 'Financial Records', icon: WalletCards, group: 'Records', end: true },
    { to: '/schedule-activity', label: 'Schedule Activity', icon: Activity, group: 'Records', end: true },
  ],
  [ROLES.STUDENT]: [
    { to: '/student', label: 'Dashboard', icon: LayoutDashboard, group: 'Overview', end: true },
    { to: '/student/schedule', label: 'My Schedule', icon: CalendarDays, group: 'Overview', end: true },
    { to: '/student/summer', label: 'Summer Courses', icon: Sun, group: 'Overview', end: true },
    { to: '/student/bachelor', label: 'Bachelor Topics', icon: Lightbulb, group: 'Overview', end: false },
    { to: '/student/appointments/available', label: 'Book Advising Appointment', icon: CalendarDays, group: 'Advising', end: true, studentType: STUDENT_TYPES.ADVISING },
    { to: '/student/appointments', label: 'My Appointments', icon: CalendarDays, group: 'Advising', end: true, studentType: STUDENT_TYPES.ADVISING },
    { to: '/student/scheduling-preferences', label: 'Scheduling Preferences', icon: SlidersHorizontal, group: 'Advising', end: true, studentType: STUDENT_TYPES.ADVISING },
    { to: '/student/slot-changes/new', label: 'Slot-change Requests', icon: ArrowLeftRight, group: 'Advising', end: true, studentType: STUDENT_TYPES.ADVISING },
    { to: '/student/schedule/swap', label: 'Schedule Swap', icon: ArrowLeftRight, group: 'Scheduling', end: true, studentType: STUDENT_TYPES.NORMAL },
    { to: '/student/swaps', label: 'Swap Requests', icon: Inbox, group: 'Scheduling', end: true, studentType: STUDENT_TYPES.NORMAL },
    { to: '/student/academic-history', label: 'Academic History', icon: History, group: 'Records', end: true, studentType: STUDENT_TYPES.ADVISING },
    { to: '/student/transaction-history', label: 'Transaction History', icon: WalletCards, group: 'Records', end: true, studentType: STUDENT_TYPES.ADVISING },
    { to: '/extra-hours', label: 'Extra-hours Requests', icon: ReceiptText, group: 'Requests and plans', end: false, studentType: STUDENT_TYPES.ADVISING },
    { to: '/student/exit-exams', label: 'Exit Exam Requests', icon: FileText, group: 'Requests and plans', end: true, studentType: STUDENT_TYPES.ADVISING },
    { to: '/student/graduation-plan', label: 'Graduation Plan', icon: GraduationCap, group: 'Requests and plans', end: true, studentType: STUDENT_TYPES.ADVISING },
  ],
  [ROLES.ADVISOR]: [
    { to: '/advisor', label: 'Dashboard', icon: LayoutDashboard, group: 'Overview', end: true },
    { to: '/advisor/office-hours', label: 'Office Hours', icon: CalendarDays, group: 'Advising', end: true },
    { to: '/students', label: 'Advising Students', icon: UsersRound, group: 'Advising', end: false },
    { to: '/slot-change-requests', label: 'Slot-change Requests', icon: ArrowLeftRight, group: 'Requests and plans', end: false },
    { to: '/extra-hours', label: 'Extra-hours Requests', icon: ReceiptText, group: 'Requests and plans', end: false },
    { to: '/advisor/graduation-plans', label: 'Graduation Plans', icon: GraduationCap, group: 'Requests and plans', end: false },
  ],
  [ROLES.COORDINATOR]: [
    { to: '/coordinator', label: 'Dashboard', icon: LayoutDashboard, group: 'Overview', end: true },
    { to: '/coordinator/requests', label: 'Requests', icon: Inbox, group: 'Overview', end: false },
    { to: '/students', label: 'Student Management', icon: UsersRound, group: 'Management', end: false },
    { to: '/coordinator/advisors', label: 'Advisor Management', icon: UserRound, group: 'Management', end: true },
    { to: '/coordinator/templates', label: 'Schedule Templates', icon: LayoutTemplate, group: 'Management', end: false },
    { to: '/coordinator/summer', label: 'Summer Courses', icon: Sun, group: 'Management', end: false },
    { to: '/bachelor', label: 'Bachelor Topics', icon: Lightbulb, group: 'Management', end: false },
    { to: '/financial-records', label: 'Financial Records', icon: WalletCards, group: 'Records', end: true },
    { to: '/schedule-activity', label: 'Schedule Activity', icon: Activity, group: 'Records', end: true },
  ],
});

export const navLinksFor = (user) => {
  const links = NAV_LINKS[user?.role] || [];
  if (!links.length) return links;

  return [
    ...links.filter((link) => !link.studentType || link.studentType === user.studentType),
  ];
};
