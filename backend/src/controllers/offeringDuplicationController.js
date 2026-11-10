import { duplicateOfferings, previewDuplicateOfferings } from '../services/offeringDuplicationService.js';

export async function previewForTerm(req, res) {
  res.json(await previewDuplicateOfferings(req.body, req.user));
}

export async function duplicateForTerm(req, res) {
  res.status(201).json(await duplicateOfferings(req.body, req.user));
}
