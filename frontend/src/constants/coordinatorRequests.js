// The request types a Coordinator decides on, in the order they appear on the Dashboard and the Requests page.
// `key` is the URL part (/coordinator/requests/<key>); `oldPath` is the standalone list page it replaces.
import { CalendarClock, ListX, BookOpen, ClipboardCheck, GraduationCap } from 'lucide-react';

export const COORDINATOR_REQUEST_TYPES = Object.freeze([
  { key: 'slot-changes', label: 'Slot changes', icon: CalendarClock, oldPath: '/slot-change-requests' },          // Reqs 43-48
  { key: 'mandatory-removals', label: 'Mandatory removals', icon: ListX, oldPath: '/coordinator/mandatory-removal-requests' }, // Reqs 65-69
  { key: 'extra-hours', label: 'Extra hours', icon: BookOpen, oldPath: '/extra-hours' },                          // Reqs 84-87
  { key: 'exit-exams', label: 'Exit exams', icon: ClipboardCheck, oldPath: '/coordinator/exit-exams' },           // Req 109
  { key: 'graduation-plans', label: 'Graduation plans', icon: GraduationCap, oldPath: '/coordinator/graduation-plans' }, // Reqs 110-113
]);

export const requestsPath = (key) => `/coordinator/requests/${key}`;
