// /api/auth — Req 1, 2, 3
import { Router } from 'express';
import {
  login, logout, me, forgotPassword, verifyResetCode, resetPassword,
} from '../controllers/authController.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

router.post('/login', login);
router.post('/logout', logout);
router.get('/me', requireAuth, me);
router.post('/forgot-password', forgotPassword);
router.post('/verify-otp', verifyResetCode);
router.post('/reset-password', resetPassword);

export default router;
