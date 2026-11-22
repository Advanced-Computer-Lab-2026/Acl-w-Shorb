// Must match ROLES in backend/src/constants/index.js.
export const ROLES = Object.freeze({
  STUDENT: 'student',
  ADVISOR: 'advisor',
  COORDINATOR: 'coordinator',
  ADMINISTRATOR: 'administrator',
});

// Normal and advising students share one area.
export const ROLE_HOME = Object.freeze({
  [ROLES.STUDENT]: '/student',
  [ROLES.ADVISOR]: '/advisor',
  [ROLES.COORDINATOR]: '/coordinator',
  [ROLES.ADMINISTRATOR]: '/admin/courses',
});

export const ROLE_LABELS = Object.freeze({
  [ROLES.STUDENT]: 'Student',
  [ROLES.ADVISOR]: 'Advisor',
  [ROLES.COORDINATOR]: 'Coordinator',
  [ROLES.ADMINISTRATOR]: 'Administrator',
});

export const homeFor = (user) => ROLE_HOME[user?.role] || '/login';
