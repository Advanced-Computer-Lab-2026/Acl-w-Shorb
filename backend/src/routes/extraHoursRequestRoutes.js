import { Router } from 'express';
import * as E from '../constants/index.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import {
  confirmMyExtraHoursDeferral,
  chooseMyExtraHoursSettlement,
  getMyApprovedExtraHoursRequest,
  getMyExtraHoursSettlementDocument,
  listAllMyExtraHoursFinancialHistory,
  listMyApprovedExtraHoursRequests,
  listMyExtraHoursFinancialHistory,
  payMyExtraHoursRequest,
} from '../controllers/extraHoursRequestController.js';

const router = Router();

// Advising students only (R88, R90-R94, R97); every handler scopes by req.user, never a client id.
router.get('/mine', requireAuth, requireRole(E.ROLES.STUDENT), listMyApprovedExtraHoursRequests);
// R97: must precede /mine/:id, which would otherwise read "financial-history" as a request id.
router.get('/mine/financial-history', requireAuth, requireRole(E.ROLES.STUDENT), listAllMyExtraHoursFinancialHistory);
// Package 17 owns /:id for request/decision details across roles and statuses.
router.get('/mine/:id', requireAuth, requireRole(E.ROLES.STUDENT), getMyApprovedExtraHoursRequest);
router.post('/:id/settlement-choice', requireAuth, requireRole(E.ROLES.STUDENT), chooseMyExtraHoursSettlement);
router.post('/:id/deferred-confirmation', requireAuth, requireRole(E.ROLES.STUDENT), confirmMyExtraHoursDeferral);
router.post('/:id/pay', requireAuth, requireRole(E.ROLES.STUDENT), payMyExtraHoursRequest);
router.get('/:id/financial-history', requireAuth, requireRole(E.ROLES.STUDENT), listMyExtraHoursFinancialHistory);
router.get('/:id/financial-records/:recordId/document', requireAuth, requireRole(E.ROLES.STUDENT), getMyExtraHoursSettlementDocument);

export default router;
