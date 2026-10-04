// /api/terms — Req 16, 17. Any logged-in user can read terms; only the Administrator can change them.
import { Router } from 'express';
import * as E from '../constants/index.js';
import {
  listTerms, getCurrent, getTerm, createTerm, updateTerm,
} from '../controllers/termController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

router.use(requireAuth);
router.get('/', listTerms);
router.get('/current', getCurrent);
router.get('/:id', getTerm);
router.post('/', requireRole(E.ROLES.ADMINISTRATOR), createTerm);
router.patch('/:id', requireRole(E.ROLES.ADMINISTRATOR), updateTerm);

export default router;
