import { Router } from 'express';
import * as E from '../constants/index.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import {
  confirmMyCardPayment,
  confirmMyExtraHoursDeferral,
  getPaymentGatewayStatus,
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
router.get('/payment-gateway', requireAuth, requireRole(E.ROLES.STUDENT), getPaymentGatewayStatus);
router.get('/mine', requireAuth, requireRole(E.ROLES.STUDENT), listMyApprovedExtraHoursRequests);
// R97: must precede /mine/:id, which would otherwise read "financial-history" as a request id.
router.get('/mine/financial-history', requireAuth, requireRole(E.ROLES.STUDENT), listAllMyExtraHoursFinancialHistory);
// Package 17 owns /:id for request/decision details across roles and statuses.
router.get('/mine/:id', requireAuth, requireRole(E.ROLES.STUDENT), getMyApprovedExtraHoursRequest);
router.post('/:id/settlement-choice', requireAuth, requireRole(E.ROLES.STUDENT), chooseMyExtraHoursSettlement);
router.post('/:id/deferred-confirmation', requireAuth, requireRole(E.ROLES.STUDENT), confirmMyExtraHoursDeferral);
router.post('/:id/pay', requireAuth, requireRole(E.ROLES.STUDENT), payMyExtraHoursRequest);
// R91/R93: the student is back from Stripe; the outcome is read from Stripe, not from the browser.
router.post('/:id/pay/confirm', requireAuth, requireRole(E.ROLES.STUDENT), confirmMyCardPayment);
router.get('/:id/financial-history', requireAuth, requireRole(E.ROLES.STUDENT), listMyExtraHoursFinancialHistory);
router.get('/:id/financial-records/:recordId/document', requireAuth, requireRole(E.ROLES.STUDENT), getMyExtraHoursSettlementDocument);

export default router;
