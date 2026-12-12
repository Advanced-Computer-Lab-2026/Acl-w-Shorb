// Reqs 35, 36, 38, 39 — normal students browse open swaps, track their own and withdraw them.
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import httpError from '../utils/httpError.js';
import {
  completeMyRequest, createMyRequest, listEligibleRequests, listMyRequests, swapBlockedReason, withdrawMyRequest,
} from '../services/swapRequestService.js';

// Normal vs Advising is studentType on the Student document, not a role — no middleware exists.
function requireNormalStudent(req) {
  if (req.user.studentType !== E.STUDENT_TYPES.NORMAL) {
    throw httpError(403, 'Only normal students can view swap requests.');
  }
}

// POST /api/swap-requests { desiredGroups: [{ groupId, tutorialNumber }] } — Req 35.
export async function createMySwapRequest(req, res) {
  requireNormalStudent(req);
  res.status(201).json(await createMyRequest(req.user._id, req.body));
}

// GET /api/swap-requests/eligible — Req 36.
export async function listEligibleSwapRequests(req, res) {
  requireNormalStudent(req);
  res.json(await listEligibleRequests(req.user._id));
}

// GET /api/swap-requests/availability: { blockedReason } when the student's schedule cannot be swapped, else null.
export async function getSwapAvailability(req, res) {
  requireNormalStudent(req);
  res.json({ blockedReason: await swapBlockedReason(req.user._id) });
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

// PATCH /api/swap-requests/:id/withdraw — Req 39.
export async function withdrawMySwapRequest(req, res) {
  requireNormalStudent(req);
  if (!mongoose.isValidObjectId(req.params.id)) {
    throw httpError(400, 'Invalid swap request id.');
  }
  res.json(await withdrawMyRequest(req.user._id, req.params.id));
}

// POST /api/swap-requests/:id/complete — Req 37.
export async function completeMySwapRequest(req, res) {
  requireNormalStudent(req);
  if (!mongoose.isValidObjectId(req.params.id)) {
    throw httpError(400, 'Invalid swap request id.');
  }
  res.json(await completeMyRequest(req.user._id, req.params.id));
}
