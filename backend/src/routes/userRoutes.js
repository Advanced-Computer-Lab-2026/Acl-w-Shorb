import { Router } from 'express';
import * as E from '../constants/index.js';
import { login, getMyProfile, updateAccountStatus , searchStudents } from '../controllers/userController.js';
import { getMyWallet } from '../controllers/walletController.js';
import { getMyAcademicHistory } from '../controllers/academicHistoryController.js';
import {
  addMySchedulingPreference,
  deleteMySchedulingPreference,
  getMySchedulingPreferences,
  saveMySchedulingPreferences,
  updateMySchedulingPreference,
} from '../controllers/schedulingPreferenceController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

// Public routes
router.post('/login', login);

router.get('/me', requireAuth, getMyProfile);
router.get('/me/wallet', requireAuth, requireRole(E.ROLES.STUDENT), getMyWallet);
router.get('/me/academic-history', requireAuth, requireRole(E.ROLES.STUDENT), getMyAcademicHistory);
router.get('/me/scheduling-preferences', requireAuth, requireRole(E.ROLES.STUDENT), getMySchedulingPreferences);
router.post('/me/scheduling-preferences', requireAuth, requireRole(E.ROLES.STUDENT), addMySchedulingPreference);
router.patch('/me/scheduling-preferences/:preferenceId', requireAuth, requireRole(E.ROLES.STUDENT), updateMySchedulingPreference);
router.delete('/me/scheduling-preferences/:preferenceId', requireAuth, requireRole(E.ROLES.STUDENT), deleteMySchedulingPreference);
router.put('/me/scheduling-preferences', requireAuth, requireRole(E.ROLES.STUDENT), saveMySchedulingPreferences);
router.patch('/:id/status', requireAuth, requireRole(E.ROLES.ADMINISTRATOR), updateAccountStatus);

// Student search autocomplete endpoint for Staff/Advisors
router.get('/search', requireAuth, searchStudents);

export default router;
