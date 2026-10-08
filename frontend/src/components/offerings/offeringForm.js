// Form helpers shared by the create / edit offering dialogs (Req 22, 25).
// Instructors are identified by email across all offerings; the backend enforces the same rules.

let nextKey = 0;
/** An instructor row for InstructorsEditor; `key` only identifies the row in the form. */
export const newInstructor = (data = {}) => ({
  key: `i${nextKey++}`, fullName: '', email: '', differentPerson: false, ...data,
});

/** Instructors from the API as editable rows. */
export const toInstructorRows = (instructors = []) => instructors.map((ins) => newInstructor({
  fullName: ins.fullName || '', email: ins.email || '', ...(ins.user ? { user: ins.user } : {}),
}));

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Same titles as the backend's personNameKey: "Dr Karim ahmed" and "Karim Ahmed" are the same name.
const NAME_TITLES = /^(?:(?:dr|prof|professor|assoc|associate|asst|assistant|eng|mr|mrs|ms|miss)(?:\.\s*|\s+))+/i;

export function personNameKey(name) {
  const clean = String(name ?? '').trim().replace(/\s+/g, ' ');
  return (clean.replace(NAME_TITLES, '') || clean).toLowerCase();
}
export const normalizeEmail = (email) => String(email ?? '').trim().toLowerCase();

/** Known instructors (from the API) with this name, ignoring titles. */
export const knownWithName = (known, name) => {
  const key = personNameKey(name);
  return key ? known.filter((k) => personNameKey(k.fullName) === key) : [];
};

/**
 * Field errors keyed by row, mirroring the backend checks. A row whose name belongs to a known instructor
 * with another email gets `sameName` (the known people) until it uses their email or is marked as a
 * different person.
 */
export function validateInstructors(rows, known = []) {
  const errors = {};
  const byEmail = new Map(known.map((k) => [normalizeEmail(k.email), k]));
  const seen = new Map();
  rows.forEach((ins) => {
    if (ins.user) return;
    const e = {};
    const email = normalizeEmail(ins.email);
    if (!ins.fullName.trim()) e.fullName = 'Full name is required';
    if (!email) e.email = 'Email is required';
    else if (!EMAIL.test(email)) e.email = 'Email is not valid';
    else if (seen.has(email) && personNameKey(seen.get(email)) !== personNameKey(ins.fullName)) {
      e.email = `Also used for ${seen.get(email)}; each instructor needs their own email`;
    } else if (byEmail.has(email) && ins.fullName.trim() && personNameKey(byEmail.get(email).fullName) !== personNameKey(ins.fullName)) {
      e.email = `This email belongs to ${byEmail.get(email).fullName}`;
    } else if (!byEmail.has(email) && !ins.differentPerson) {
      const sameName = knownWithName(known, ins.fullName);
      if (sameName.length) e.sameName = sameName;
    }
    if (email && !seen.has(email)) seen.set(email, ins.fullName);
    if (Object.keys(e).length) errors[ins.key] = e;
  });
  return errors;
}

/** Instructor rows in the shape the API expects. */
export const instructorsPayload = (rows) => rows.map((ins) => (ins.user
  ? { user: ins.user }
  : {
    fullName: ins.fullName.trim(),
    email: normalizeEmail(ins.email),
    ...(ins.differentPerson ? { differentPerson: true } : {}),
  }));
