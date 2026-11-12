// /api/course-offerings: Reqs 22, 23, 25, 26, 27. Administrator only.
// Other roles read offerings through their own features (schedules, slot assignment, templates).
import { Router } from 'express';
import * as E from '../constants/index.js';
import {
  listTerms, listInstructors, listOfferings, getOffering, createOffering, updateOffering, deleteOffering,
  previewDuplicate, duplicate,
  addSection, updateSection, deleteSection,
  publishOffering, unpublishOffering, publishForTerm, unpublishForTerm,
} from '../controllers/courseOfferingController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

router.use(requireAuth, requireRole(E.ROLES.ADMINISTRATOR));

router.get('/terms', listTerms);
router.get('/instructors', listInstructors);
router.get('/', listOfferings);
router.post('/', createOffering);
router.post('/duplicate/preview', previewDuplicate);
router.post('/duplicate', duplicate);
router.post('/publish', publishForTerm);
router.post('/unpublish', unpublishForTerm);

router.get('/:id', getOffering);
router.patch('/:id', updateOffering);
router.delete('/:id', deleteOffering);
router.post('/:id/publish', publishOffering);
router.post('/:id/unpublish', unpublishOffering);

router.post('/:id/sections', addSection);
router.patch('/:id/sections/:sectionId', updateSection);
router.delete('/:id/sections/:sectionId', deleteSection);

export default router;
