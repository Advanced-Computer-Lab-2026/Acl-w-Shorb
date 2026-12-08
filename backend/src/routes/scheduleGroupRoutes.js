// /api/schedule-groups — standard schedule templates for normal students (Req 28, 29, 30).
import { Router } from 'express';
import * as E from '../constants/index.js';
import {
  getBuilder, previewGroup, listGroups, getGroup, getGroupBuilder, createGroup, updateGroup, publishGroup,
  assignStudents, listGroupStudents, listGroupCandidates,
} from '../controllers/scheduleGroupController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { postAutoCreateApply, postAutoCreatePreview } from '../controllers/scheduleGroupAutoController.js';

const router = Router();
const canRead = requireRole(E.ROLES.COORDINATOR, E.ROLES.ADMINISTRATOR);
const canEdit = requireRole(E.ROLES.COORDINATOR);

router.use(requireAuth);
router.get('/builder', canRead, getBuilder);
router.get('/', canRead, listGroups);
router.get('/:id', canRead, getGroup);
router.get('/:id/builder', canRead, getGroupBuilder);
router.get('/:id/students', canRead, listGroupStudents);
router.get('/:id/candidates', canRead, listGroupCandidates);
router.post('/preview', canEdit, previewGroup);
router.post('/auto-create/preview', canEdit, postAutoCreatePreview);
router.post('/auto-create/apply', canEdit, postAutoCreateApply);
router.post('/', canEdit, createGroup);
router.patch('/:id', canEdit, updateGroup);
router.post('/:id/publish', canEdit, publishGroup);
router.post('/:id/students', canEdit, assignStudents);

export default router;
