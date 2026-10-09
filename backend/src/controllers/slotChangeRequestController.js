// Req 40 — POST /api/slot-change-requests.
import * as E from '../constants/index.js';
import httpError from '../utils/httpError.js';
import { createSlotChangeRequest } from '../services/slotChangeRequestService.js';

export async function createMySlotChangeRequest(req, res) {
  if (req.user.studentType !== E.STUDENT_TYPES.ADVISING) {
    throw httpError(403, 'Only advising students can create slot-change requests.');
  }
  res.status(201).json(await createSlotChangeRequest(req.user._id, req.body));
}
