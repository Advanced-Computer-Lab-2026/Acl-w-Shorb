// Req 108 — advisors request exit exams. Req 109 — the Coordinator decides them. (115: student view.)
import { createExitExamRequest, decideExitExamRequest, listExitExamRequests } from '../services/exitExamService.js';

// POST /api/exit-exam-requests — 201 with the pending request; 409 when the student does not qualify.
export async function createRequest(req, res) {
  res.status(201).json(await createExitExamRequest(req.user, req.body));
}

// GET /api/exit-exam-requests?status=pending — Req 109: requests for the Coordinator.
export async function listRequests(req, res) {
  res.json(await listExitExamRequests(req.query));
}

// PATCH /api/exit-exam-requests/:id/decision — Req 109: { decision: 'approved' | 'rejected', note }.
export async function decideRequest(req, res) {
  res.json(await decideExitExamRequest(req.user, req.params.id, req.body));
}
