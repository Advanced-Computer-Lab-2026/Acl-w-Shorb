// Req 108 — an advisor requests an exit exam for an advising student with exactly one remaining failed
// course that cannot be repeated before graduation. Approval is Req 109, the student's view is Req 115.
//
// Rules (change them here):
//   - Advisors only, advising students only.
//   - "Remaining failed course" = failed or unattended and never passed, not approved for removal
//     (the same definition the graduation plan uses). The student must have exactly one.
//   - The advisor names the reason (not offered / no valid placement / other) and explains it. The reason
//     is not checked against offering data: future offerings are not known.
//   - One live (pending or approved) request per student and course; a rejected or withdrawn one can be redone.
import * as E from '../constants/index.js';
import { ExitExamRequest } from '../models/index.js';
import httpError from '../utils/httpError.js';
import { loadAdvisingStudent, loadContext, personOf } from './graduationPlanService.js';

const MIN_EXPLANATION = 10;
const MAX_EXPLANATION = 2000;

/**
 * POST body: { studentId, justification: 'not_offered' | 'no_valid_placement' | 'other', explanation }
 * The course is not chosen by the advisor: it is the student's only remaining failed course.
 */
export async function createExitExamRequest(advisor, body = {}) {
  if (!body.studentId) throw httpError(400, 'studentId is required.');
  if (!E.values(E.EXIT_EXAM_JUSTIFICATIONS).includes(body.justification)) {
    throw httpError(400, `justification must be one of: ${E.values(E.EXIT_EXAM_JUSTIFICATIONS).join(', ')}.`);
  }
  const explanation = String(body.explanation ?? '').trim();
  if (explanation.length < MIN_EXPLANATION) {
    throw httpError(400, 'Explain why the course cannot be placed in the next Winter, Spring or Summer term.');
  }
  if (explanation.length > MAX_EXPLANATION) throw httpError(400, `The explanation is limited to ${MAX_EXPLANATION} characters.`);

  const student = await loadAdvisingStudent(advisor, body.studentId, 'Exit exams are requested by advisors for advising students.');
  const ctx = await loadContext(student);

  const failed = [...ctx.failedIds];
  if (failed.length === 0) throw httpError(409, 'This student has no remaining failed course, so an exit exam is not needed.');
  if (failed.length > 1) {
    const codes = failed.map((id) => ctx.remaining.get(id)?.code).filter(Boolean).join(', ');
    throw httpError(409, `This student has ${failed.length} remaining failed courses (${codes}). An exit exam is only for exactly one.`);
  }
  const course = ctx.remaining.get(failed[0]);
  if (!course) throw httpError(409, "The student's remaining failed course could not be found in the catalogue.");

  const by = personOf(advisor);
  try {
    return await ExitExamRequest.create({
      student: student._id,
      studentSnapshot: {
        user: student._id, fullName: student.fullName, email: student.email, role: E.ROLES.STUDENT, studentId: student.studentId,
      },
      course: course.id,
      courseCode: course.code,
      justification: body.justification,
      explanation,
      requestedBy: by,
      history: [{ to: E.DECISION_STATUS.PENDING, by, note: 'Exit exam requested' }],
    });
  } catch (err) {
    if (err?.code === 11000) {
      throw httpError(409, `There is already a pending or approved exit-exam request for ${course.code}.`);
    }
    throw err;
  }
}
