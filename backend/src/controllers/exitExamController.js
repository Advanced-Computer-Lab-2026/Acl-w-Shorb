// Req 108 — advisors request exit exams. Req 109 — the Coordinator decides them. Req 115 — students see theirs.
import {
  createExitExamRequest, decideExitExamRequest, listExitExamRequests, listMyExitExamRequests,
} from '../services/exitExamService.js';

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

// GET /api/exit-exam-requests/mine — Req 115: my exit-exam requests, statuses and response notes.
export async function myRequests(req, res) {
  res.json(await listMyExitExamRequests(req.user));
}
