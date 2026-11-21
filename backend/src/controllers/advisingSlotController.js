// Req 75-78: Advisor / Coordinator views, assigns, changes and removes the slots of one course in an advising draft.
import { assignSlot, listItemSlots, removeSlot } from '../services/advisingSlotService.js';

// GET /api/schedule/:scheduleId/items/:itemId/slots                       (Req 75)
export async function getItemSlots(req, res) {
  res.json(await listItemSlots(req.params.scheduleId, req.params.itemId, req.user));
}

// PUT /api/schedule/:scheduleId/items/:itemId/slots/:type  { sectionId }  (Req 76 assign, Req 77 change)
export async function putItemSlot(req, res) {
  const { scheduleId, itemId, type } = req.params;
  res.json(await assignSlot(scheduleId, itemId, type, req.body?.sectionId, req.user));
}

// DELETE /api/schedule/:scheduleId/items/:itemId/slots/:type              (Req 78)
export async function deleteItemSlot(req, res) {
  const { scheduleId, itemId, type } = req.params;
  res.json(await removeSlot(scheduleId, itemId, type, req.user));
}
