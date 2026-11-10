import { Router } from 'express';
import * as E from '../constants/index.js';
import { listFinancialRecords } from '../controllers/financialRecordController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

router.get('/', requireAuth, requireRole(E.ROLES.COORDINATOR, E.ROLES.ADMINISTRATOR), listFinancialRecords);

export default router;
