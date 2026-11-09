// /api/calendar — Req 116 (normal and advising students).
import { Router } from 'express';
import * as E from '../constants/index.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import {
  connectGoogle, disconnect, googleCallback, status, sync,
} from '../controllers/calendarController.js';

const router = Router();

// Reached by Google's redirect, so it has no login check; the signed, expiring state identifies the user.
router.get('/google/callback', googleCallback);

router.use(requireAuth, requireRole(E.ROLES.STUDENT));
router.get('/status', status);
router.get('/google/connect', connectGoogle);
router.post('/sync', sync);
router.delete('/google', disconnect);

export default router;
