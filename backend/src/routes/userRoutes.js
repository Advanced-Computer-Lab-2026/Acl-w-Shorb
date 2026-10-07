import { Router } from 'express';
import * as E from '../constants/index.js';
import { getMyProfile, updateAccountStatus , searchStudents } from '../controllers/userController.js';
import { getMyWallet } from '../controllers/walletController.js';
import { getMyAcademicHistory } from '../controllers/academicHistoryController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

router.get('/me', requireAuth, getMyProfile);
router.get('/me/wallet', requireAuth, requireRole(E.ROLES.STUDENT), getMyWallet);
router.get('/me/academic-history', requireAuth, requireRole(E.ROLES.STUDENT), getMyAcademicHistory);
router.patch('/:id/status', requireAuth, requireRole(E.ROLES.ADMINISTRATOR), updateAccountStatus);

// Student search autocomplete endpoint for Staff/Advisors
router.get('/search', requireAuth, searchStudents);

export default router;
