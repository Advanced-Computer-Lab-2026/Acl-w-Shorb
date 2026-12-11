// Summer course registration (Sprint 3 extra feature), mounted at /api/summer.
import { Router } from 'express';
import * as E from '../constants/index.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import {
  cancelOffering, confirmOffering, confirmPayment, createOffering, getAdminOptions, getMine, getOffering, listOfferings,
  payBalance, register, withdraw,
} from '../controllers/summerController.js';

const router = Router();
const admin = [requireAuth, requireRole(E.ROLES.ADMINISTRATOR)];
const student = [requireAuth, requireRole(E.ROLES.STUDENT)];

// Administrator: open summer courses, see who registered, confirm or cancel (refunds the deposits).
router.get('/admin/options', ...admin, getAdminOptions);
router.get('/admin/offerings', ...admin, listOfferings);
router.post('/admin/offerings', ...admin, createOffering);
router.get('/admin/offerings/:id', ...admin, getOffering);
router.post('/admin/offerings/:id/confirm', ...admin, confirmOffering);
router.post('/admin/offerings/:id/cancel', ...admin, cancelOffering);

// Student (normal or advising): eligible courses by round, register with the deposit, pay the rest, withdraw.
router.get('/mine', ...student, getMine);
router.post('/registrations', ...student, register);
router.post('/registrations/:id/pay', ...student, payBalance);
router.post('/registrations/:id/confirm-payment', ...student, confirmPayment);
router.post('/registrations/:id/withdraw', ...student, withdraw);

export default router;
