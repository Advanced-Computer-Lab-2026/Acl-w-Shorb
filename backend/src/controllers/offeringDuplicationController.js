import { duplicateOfferings } from '../services/offeringDuplicationService.js';

export async function duplicateForTerm(req, res) {
  res.status(201).json(await duplicateOfferings(req.body, req.user));
}
