// Req 108 — advisors request exit exams. (109: coordinator decision, 115: student view.)
import { createExitExamRequest } from '../services/exitExamService.js';

// POST /api/exit-exam-requests — 201 with the pending request; 409 when the student does not qualify.
export async function createRequest(req, res) {
  res.status(201).json(await createExitExamRequest(req.user, req.body));
}
