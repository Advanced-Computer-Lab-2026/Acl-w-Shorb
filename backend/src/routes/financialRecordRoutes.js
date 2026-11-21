import { Router } from 'express';
import * as E from '../constants/index.js';
import { listFinancialRecords, reverseExtraHoursCharge, showFinancialRecord } from '../controllers/financialRecordController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

router.use(requireAuth, requireRole(E.ROLES.COORDINATOR, E.ROLES.ADMINISTRATOR));
router.get('/', listFinancialRecords);
router.get('/:id', showFinancialRecord);
router.post('/:id/reversal', reverseExtraHoursCharge);

export default router;
