// Package 17 only: request, decision, status/history, and pre-approval withdrawal.
// Settlement and financial operations belong to packages 18 and 19.
import { Router } from 'express';
import * as E from '../constants/index.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import * as controller from '../controllers/extraHoursController.js';

const router = Router();
router.use(requireAuth);
router.get('/options/:studentId', requireRole(E.ROLES.ADVISOR), controller.options);
router.post('/preview', requireRole(E.ROLES.ADVISOR), controller.preview);
router.post('/', requireRole(E.ROLES.ADVISOR), controller.create);
router.get('/', controller.list);
router.get('/:id', controller.detail);
router.post('/:id/decision', requireRole(E.ROLES.COORDINATOR), controller.decide);
router.post('/:id/withdraw', requireRole(E.ROLES.ADVISOR), controller.withdraw);
export default router;
