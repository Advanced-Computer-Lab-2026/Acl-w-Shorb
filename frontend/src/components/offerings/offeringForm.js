// Form helpers shared by the create / edit offering dialogs (Req 22, 25).
// Instructors are existing staff accounts; the backend checks the same rules.

let nextKey = 0;
/** An instructor row for InstructorsEditor; `key` only identifies the row in the form. */
export const newInstructor = (data = {}) => ({ key: `i${nextKey++}`, user: null, fullName: '', email: '', ...data });

/** Instructors from the API as rows. Older free-text instructors have no `user` and must be replaced. */
export const toInstructorRows = (instructors = []) => instructors.map((ins) => newInstructor({
  user: ins.user ?? null, fullName: ins.fullName || '', email: ins.email || '',
}));

/** A staff account (from GET /course-offerings/instructors) as a row. */
export const accountRow = (account) => newInstructor({ user: account._id, fullName: account.fullName, email: account.email });

export const normalizeEmail = (email) => String(email ?? '').trim().toLowerCase();

// Same titles as the backend's personNameKey: "Dr Karim ahmed" and "Karim Ahmed" are the same name.
const NAME_TITLES = /^(?:(?:dr|prof|professor|assoc|associate|asst|assistant|eng|mr|mrs|ms|miss)(?:\.\s*|\s+))+/i;
export function personNameKey(name) {
  const clean = String(name ?? '').trim().replace(/\s+/g, ' ');
  return (clean.replace(NAME_TITLES, '') || clean).toLowerCase();
}

/** Field errors keyed by row: every instructor must be a staff account. */
export function validateInstructors(rows) {
  const errors = {};
  rows.forEach((ins) => {
    if (!ins.user) errors[ins.key] = 'Not a staff account. Remove it and choose an instructor from the list.';
  });
  return errors;
}

/** Instructor rows in the shape the API expects. */
export const instructorsPayload = (rows) => rows.map((ins) => ({ user: ins.user }));
