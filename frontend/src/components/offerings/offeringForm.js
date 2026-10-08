// Form helpers shared by the create / edit offering dialogs (Req 22, 25).

let nextKey = 0;
/** An instructor row for InstructorsEditor; `key` only identifies the row in the form. */
export const newInstructor = (data = {}) => ({ key: `i${nextKey++}`, fullName: '', email: '', ...data });

/** Instructors from the API as editable rows. */
export const toInstructorRows = (instructors = []) => instructors.map((ins) => newInstructor({
  fullName: ins.fullName || '', email: ins.email || '', ...(ins.user ? { user: ins.user } : {}),
}));

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Field errors keyed by row, mirroring the backend checks (name required, email format). */
export function validateInstructors(rows) {
  const errors = {};
  rows.forEach((ins) => {
    if (ins.user) return;
    const e = {};
    if (!ins.fullName.trim()) e.fullName = 'Full name is required';
    if (ins.email.trim() && !EMAIL.test(ins.email.trim())) e.email = 'Email is not valid';
    if (Object.keys(e).length) errors[ins.key] = e;
  });
  return errors;
}

/** Instructor rows in the shape the API expects. */
export const instructorsPayload = (rows) => rows.map((ins) => (ins.user
  ? { user: ins.user }
  : { fullName: ins.fullName.trim(), ...(ins.email.trim() ? { email: ins.email.trim() } : {}) }));
