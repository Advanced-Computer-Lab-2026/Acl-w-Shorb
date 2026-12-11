// Summer course registration (Sprint 3 extra feature). Thin handlers: the rules live in services/summerService.js.
import * as summer from '../services/summerService.js';

const noStore = (res) => res.set('Cache-Control', 'private, no-store');

// Administrator
export async function getAdminOptions(req, res) { res.json(await summer.adminOptions()); }
export async function listOfferings(req, res) { res.json(await summer.listSummerOfferings()); }
export async function getOffering(req, res) { res.json(await summer.getSummerOffering(req.params.id)); }
export async function createOffering(req, res) { res.status(201).json(await summer.createSummerOffering(req.user, req.body)); }
export async function confirmOffering(req, res) {
  const result = await summer.confirmSummerOffering(req.user, req.params.id);
  res.json({ message: `${result.courseCode} is confirmed. The students were told to pay the remaining half.`, ...result });
}
export async function cancelOffering(req, res) {
  const result = await summer.cancelSummerOffering(req.user, req.params.id, req.body);
  res.json({ message: `${result.courseCode} is cancelled. ${result.refunded} deposit${result.refunded === 1 ? '' : 's'} refunded to the students' wallets.`, ...result });
}

// Student
export async function getMine(req, res) { noStore(res); res.json(await summer.studentSummary(req.user)); }
export async function register(req, res) { noStore(res); res.status(201).json(await summer.register(req.user, req.body)); }
export async function payBalance(req, res) { noStore(res); res.json(await summer.payBalance(req.user, req.params.id, req.body)); }
export async function confirmPayment(req, res) { noStore(res); res.json(await summer.confirmCardPayment(req.user, req.params.id, req.body)); }
export async function withdraw(req, res) {
  noStore(res);
  const result = await summer.withdraw(req.user, req.params.id);
  res.json({ message: 'Registration withdrawn. The deposit is not refunded.', ...result });
}
