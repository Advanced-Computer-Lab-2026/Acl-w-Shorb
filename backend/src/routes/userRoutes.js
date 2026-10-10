import { Router } from 'express';
import * as E from '../constants/index.js';
import { getMyProfile, listUsers, updateAccountStatus, searchStudents } from '../controllers/userController.js';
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

router.get('/me', requireAuth, getMyProfile);
router.get('/me/wallet', requireAuth, requireRole(E.ROLES.STUDENT), getMyWallet);
router.get('/me/academic-history', requireAuth, requireRole(E.ROLES.STUDENT), getMyAcademicHistory);
router.get('/me/scheduling-preferences', requireAuth, requireRole(E.ROLES.STUDENT), getMySchedulingPreferences);
router.post('/me/scheduling-preferences', requireAuth, requireRole(E.ROLES.STUDENT), addMySchedulingPreference);
router.patch('/me/scheduling-preferences/:preferenceId', requireAuth, requireRole(E.ROLES.STUDENT), updateMySchedulingPreference);
router.delete('/me/scheduling-preferences/:preferenceId', requireAuth, requireRole(E.ROLES.STUDENT), deleteMySchedulingPreference);
router.put('/me/scheduling-preferences', requireAuth, requireRole(E.ROLES.STUDENT), saveMySchedulingPreferences);
// Req 10: Administrator lists accounts and activates / deactivates them.
router.get('/', requireAuth, requireRole(E.ROLES.ADMINISTRATOR), listUsers);
router.patch('/:id/status', requireAuth, requireRole(E.ROLES.ADMINISTRATOR), updateAccountStatus);

// Student search autocomplete endpoint for Staff/Advisors
// Staff-only student search (Schedule Lookup page). Students must never list other students (rule 6).
router.get('/search', requireAuth, requireRole(E.ROLES.ADVISOR, E.ROLES.COORDINATOR, E.ROLES.ADMINISTRATOR), searchStudents);

export default router;
