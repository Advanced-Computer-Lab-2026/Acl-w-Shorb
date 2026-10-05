// /api/schedule-groups — standard schedule templates for normal students (Req 28; 29 and 30 add to this file).
import { Router } from 'express';
import * as E from '../constants/index.js';
import {
  getBuilder, listGroups, getGroup, createGroup, publishGroup,
} from '../controllers/scheduleGroupController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();
const canRead = requireRole(E.ROLES.COORDINATOR, E.ROLES.ADMINISTRATOR);
const canEdit = requireRole(E.ROLES.COORDINATOR);

router.use(requireAuth);
router.get('/builder', canRead, getBuilder);
router.get('/', canRead, listGroups);
router.get('/:id', canRead, getGroup);
router.post('/', canEdit, createGroup);
router.post('/:id/publish', canEdit, publishGroup);

export default router;
