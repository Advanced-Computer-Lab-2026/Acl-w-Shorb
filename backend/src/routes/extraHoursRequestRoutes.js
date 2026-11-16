import { Router } from 'express';
import * as E from '../constants/index.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import {
  confirmMyExtraHoursDeferral,
  chooseMyExtraHoursSettlement,
  getMyApprovedExtraHoursRequest,
  getMyExtraHoursSettlementDocument,
  listMyApprovedExtraHoursRequests,
  listMyExtraHoursFinancialHistory,
  payMyExtraHoursRequest,
} from '../controllers/extraHoursRequestController.js';

const router = Router();

router.get('/mine', requireAuth, requireRole(E.ROLES.STUDENT), listMyApprovedExtraHoursRequests);
// Package 17 owns /:id for request/decision details across roles and statuses.
router.get('/mine/:id', requireAuth, requireRole(E.ROLES.STUDENT), getMyApprovedExtraHoursRequest);
router.post('/:id/settlement-choice', requireAuth, requireRole(E.ROLES.STUDENT), chooseMyExtraHoursSettlement);
router.post('/:id/deferred-confirmation', requireAuth, requireRole(E.ROLES.STUDENT), confirmMyExtraHoursDeferral);
router.post('/:id/pay', requireAuth, requireRole(E.ROLES.STUDENT), payMyExtraHoursRequest);
router.get('/:id/financial-history', requireAuth, requireRole(E.ROLES.STUDENT), listMyExtraHoursFinancialHistory);
router.get('/:id/financial-records/:recordId/document', requireAuth, requireRole(E.ROLES.STUDENT), getMyExtraHoursSettlementDocument);

export default router;
