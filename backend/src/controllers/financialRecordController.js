import { getFinancialRecord, getFinancialRecords } from '../services/financialRecordService.js';
import { reverseFinancialRecord } from '../services/financialReversalService.js';

// GET /api/financial-records?search&dateFrom&dateTo&settlementOption&status&page&pageSize (R98-R100):
// each payment attempt or deferred charge is a record. Returns { financialRecords, total, page, pageSize }.
export async function listFinancialRecords(req, res) {
  res.json(await getFinancialRecords(req.query));
}

// GET /api/financial-records/:id: details for one payment attempt or deferred charge.
export async function showFinancialRecord(req, res) {
  res.json({ financialRecord: await getFinancialRecord(req.params.id) });
}

export async function reverseExtraHoursCharge(req, res) {
  await reverseFinancialRecord(req.params.id, req.body?.reason, req.user);
  res.set('Cache-Control', 'no-store').json({ financialRecord: await getFinancialRecord(req.params.id) });
}
