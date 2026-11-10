import { getFinancialRecords } from '../services/financialRecordService.js';

// GET /api/financial-records: each payment attempt or deferred charge is a record.
export async function listFinancialRecords(req, res) {
  res.json({ financialRecords: await getFinancialRecords(req.query) });
}
