import { getFinancialRecord, getFinancialRecords } from '../services/financialRecordService.js';

// GET /api/financial-records: each payment attempt or deferred charge is a record.
export async function listFinancialRecords(req, res) {
  res.json({ financialRecords: await getFinancialRecords(req.query) });
}

// GET /api/financial-records/:id: details for one payment attempt or deferred charge.
export async function showFinancialRecord(req, res) {
  res.json({ financialRecord: await getFinancialRecord(req.params.id) });
}
