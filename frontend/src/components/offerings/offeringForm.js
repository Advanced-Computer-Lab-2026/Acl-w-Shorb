// Form helpers shared by the create / edit offering dialogs (Req 22, 25).
// Instructors are doctors and TAs (not user accounts); the backend checks the same rules.

let nextKey = 0;
/** An instructor row for InstructorsEditor; `key` only identifies the row in the form. */
export const newInstructor = (data = {}) => ({
  key: `i${nextKey++}`, instructorId: null, kind: null, fullName: '', email: '', ...data,
});

/** Instructors from the API as rows. Older entries (staff accounts, free text) have no `instructorId` and must be replaced. */
export const toInstructorRows = (instructors = []) => instructors.map((ins) => newInstructor({
  instructorId: ins.instructorId ?? null, kind: ins.kind ?? null, fullName: ins.fullName || '', email: ins.email || '',
}));

/** A doctor or TA (from GET /course-offerings/instructors) as a row. */
export const accountRow = (instructor) => newInstructor({
  instructorId: instructor._id, kind: instructor.kind, fullName: instructor.fullName, email: instructor.email,
});

export const normalizeEmail = (email) => String(email ?? '').trim().toLowerCase();

// Same titles as the backend's personNameKey: "Dr Karim ahmed" and "Karim Ahmed" are the same name.
const NAME_TITLES = /^(?:(?:dr|prof|professor|assoc|associate|asst|assistant|eng|mr|mrs|ms|miss)(?:\.\s*|\s+))+/i;
export function personNameKey(name) {
  const clean = String(name ?? '').trim().replace(/\s+/g, ' ');
  return (clean.replace(NAME_TITLES, '') || clean).toLowerCase();
}

/** Field errors keyed by row: every instructor must be a doctor or TA. */
export function validateInstructors(rows) {
  const errors = {};
  rows.forEach((ins) => {
    if (!ins.instructorId) errors[ins.key] = 'Not a doctor or TA. Remove it and choose an instructor from the list.';
  });
  return errors;
}

/** Instructor rows in the shape the API expects. */
export const instructorsPayload = (rows) => rows.map((ins) => ({ instructorId: ins.instructorId }));
