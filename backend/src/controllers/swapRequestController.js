// Reqs 36, 38 — normal students browse open swaps they can complete and track their own.
import * as E from '../constants/index.js';
import httpError from '../utils/httpError.js';
import { listEligibleRequests, listMyRequests } from '../services/swapRequestService.js';

// Normal vs Advising is studentType on the Student document, not a role — no middleware exists.
function requireNormalStudent(req) {
  if (req.user.studentType !== E.STUDENT_TYPES.NORMAL) {
    throw httpError(403, 'Only normal students can view swap requests.');
  }
}

// GET /api/swap-requests/eligible — Req 36.
export async function listEligibleSwapRequests(req, res) {
  requireNormalStudent(req);
  res.json(await listEligibleRequests(req.user._id));
}

// GET /api/swap-requests/mine?status=open — Req 38.
export async function listMySwapRequests(req, res) {
  requireNormalStudent(req);
  const { status } = req.query;
  if (status && !E.values(E.SWAP_STATUS).includes(status)) {
    throw httpError(400, `Status must be one of: ${E.values(E.SWAP_STATUS).join(', ')}`);
  }
  res.json(await listMyRequests(req.user._id, status || null));
}
