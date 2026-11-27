export const REVIEW_FILTERS = ['student', 'status', 'advisor', 'course', 'submittedFrom', 'submittedTo'];

export function updateReviewQuery(previous, key, value) {
  const next = new URLSearchParams(previous);
  // Dashboard links pair the exact student filter with a visible student-ID search.
  // Editing/clearing that search should return to the normal, unrestricted search.
  if (key === 'search' && value !== next.get('search')) next.delete('student');
  if (value) next.set(key, value); else next.delete(key);
  if (key !== 'page') next.delete('page');
  return next;
}

export function reviewDateError(from, to) {
  return from && to && from > to ? 'Submitted from must be on or before Submitted to.' : '';
}

export function formatReviewDate(value) {
  const date = value ? new Date(value) : null;
  return date && Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat('en-GB', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Cairo', // GUC time, like the financial records
  }).format(date) : 'Not recorded';
}

export function reviewBackLink(search) {
  return `/slot-change-requests${typeof search === 'string' && search.startsWith('?') ? search : ''}`;
}
