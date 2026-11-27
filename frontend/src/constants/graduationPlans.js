// Labels and colours for graduation plans (Reqs 103-107) and exit-exam requests (Reqs 108, 109, 115).
export const PLAN_STATUS_LABELS = { draft: 'Draft', submitted: 'Submitted', accepted: 'Accepted', rejected: 'Rejected' };
export const PLAN_STATUS_COLORS = { draft: 'gray', submitted: 'amber', accepted: 'green', rejected: 'red' };

export const DECISION_LABELS = { pending: 'Pending', approved: 'Approved', rejected: 'Rejected', withdrawn: 'Withdrawn' };
export const DECISION_COLORS = { pending: 'amber', approved: 'green', rejected: 'red', withdrawn: 'gray' };

export const JUSTIFICATION_LABELS = {
  not_offered: 'The course is not offered',
  no_valid_placement: 'No valid placement is left',
  other: 'Other reason',
};

export const SEASON_LABELS = { winter: 'Winter', spring: 'Spring', summer: 'Summer' };

// Same key format as the backend ("2027/2028|spring").
export const termKey = (t) => `${t.academicYear}|${t.season}`;
export const termLabel = (t) => `${SEASON_LABELS[t.season] ?? t.season} ${t.academicYear}`;

export function formatDate(value) {
  if (!value) return 'Not available';
  const date = new Date(value);
  // en-GB like the rest of the app ("27 Nov 2026"), not the browser's locale ("Nov 27, 2026").
  return Number.isNaN(date.getTime()) ? 'Not available' : new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium' }).format(date);
}
