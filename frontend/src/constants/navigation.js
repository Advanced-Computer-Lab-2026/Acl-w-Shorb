// Sidebar links for each role. To add a page to a role's sidebar, add one line here.
import { BookOpen } from 'lucide-react';
import { ROLES } from './roles';

export const NAV_LINKS = Object.freeze({
  [ROLES.ADMINISTRATOR]: [
    { to: '/admin/courses', label: 'Course Catalogue', icon: BookOpen },
  ],
  [ROLES.STUDENT]: [],
  [ROLES.ADVISOR]: [],
  [ROLES.COORDINATOR]: [],
});

export const navLinksFor = (user) => NAV_LINKS[user?.role] || [];
