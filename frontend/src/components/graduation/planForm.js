// Turns the editor's state (course -> chosen term) into the request body for Reqs 103, 104, 106.
// Pure functions, kept out of the JSX so they can be tested.
import { termKey } from '../../constants/graduationPlans.js';

// assign: { [courseId]: termKey }. `dropped` counts planned courses whose term is no longer offered.
export function initialAssignments(plan, terms) {
  const keys = new Set(terms.map(termKey));
  const assign = {};
  let dropped = 0;
  (plan?.terms || []).forEach((t) => (t.courses || []).forEach((c) => {
    if (keys.has(termKey(t))) assign[String(c.course)] = termKey(t);
    else dropped += 1;
  }));
  return { assign, dropped };
}

export function hoursByTerm(courses, assign) {
  const out = {};
  courses.forEach((c) => {
    const key = assign[c.courseId];
    if (key) out[key] = (out[key] || 0) + c.creditHours;
  });
  return out;
}

export function buildPlanBody({ terms, courses, assign, exitExamRequestId, unfinished, studentId }) {
  const body = {
    terms: terms
      .map((t) => ({
        academicYear: t.academicYear,
        season: t.season,
        courseIds: courses.filter((c) => assign[c.courseId] === termKey(t)).map((c) => c.courseId),
      }))
      .filter((t) => t.courseIds.length),
  };
  if (exitExamRequestId) body.exitExamRequestId = exitExamRequestId;
  if (unfinished) body.unfinished = true;
  if (studentId) body.studentId = studentId;
  return body;
}
