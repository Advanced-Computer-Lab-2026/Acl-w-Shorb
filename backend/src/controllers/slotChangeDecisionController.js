// Req 47, 48: Advisor / Coordinator compares, approves or rejects an advising-student slot-change request.
import { approveSlotChange, compareSlotChange, rejectSlotChange } from '../services/slotChangeDecisionService.js';

// GET /api/slot-change-requests/:id/alternatives
export async function getSlotChangeAlternatives(req, res) {
  res.json(await compareSlotChange(req.params.id, req.user));
}

// PATCH /api/slot-change-requests/:id/approve   { approvedSectionId, responseNote? }
export async function approveSlotChangeRequest(req, res) {
  const { approvedSectionId, responseNote } = req.body || {};
  res.json(await approveSlotChange(req.params.id, req.user, { approvedSectionId, responseNote }));
}

// PATCH /api/slot-change-requests/:id/reject    { responseNote? }
export async function rejectSlotChangeRequest(req, res) {
  res.json(await rejectSlotChange(req.params.id, req.user, { responseNote: req.body?.responseNote }));
}
