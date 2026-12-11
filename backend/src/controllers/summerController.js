// Summer course registration (Sprint 3 extra feature). Thin handlers: the rules live in services/summerService.js.
import * as summer from '../services/summerService.js';
import { assignClasses } from '../services/summerClassService.js';
import { recordResults } from '../services/summerResultService.js';

const noStore = (res) => res.set('Cache-Control', 'private, no-store');

// Administrator (and, for reading and assigning classes, the Coordinator)
export async function getRounds(req, res) { res.json(await summer.roundsOverview(req.query.term)); }
export async function changeDeadline(req, res) { res.json(await summer.changeRoundDeadline(req.params.termId, req.params.round, req.body)); }
export async function getAdminOptions(req, res) { res.json(await summer.adminOptions(req.query)); }
export async function getCourseInstructors(req, res) { res.json(await summer.courseInstructors(req.params.courseId)); }
export async function updateOffering(req, res) { res.json(await summer.updateSummerOffering(req.params.id, req.body)); }
export async function setRegistration(req, res) { res.json(await summer.setRegistrationOpen(req.params.id, req.body)); }
export async function remindUnpaid(req, res) {
  const { reminded } = await summer.remindUnpaid(req.params.id);
  res.json({ message: `${reminded} student${reminded === 1 ? ' was' : 's were'} reminded to pay.`, reminded });
}
export async function assignSummerClasses(req, res) {
  const result = await assignClasses(req.params.id);
  res.json({ message: `${result.assigned} student${result.assigned === 1 ? ' was' : 's were'} given classes.`, ...result });
}
export async function recordSummerResults(req, res) {
  const result = await recordResults(req.user, req.params.id, req.body);
  res.json({ message: `${result.saved} result${result.saved === 1 ? '' : 's'} saved.`, ...result });
}
export async function getOffering(req, res) { res.json(await summer.getSummerOffering(req.params.id)); }
export async function createOffering(req, res) { res.status(201).json(await summer.createSummerOffering(req.user, req.body)); }
export async function confirmOffering(req, res) {
  const result = await summer.confirmSummerOffering(req.user, req.params.id);
  res.json({ message: `${result.courseCode} is confirmed. The students were told to pay the remaining half.`, ...result });
}
export async function cancelOffering(req, res) {
  const result = await summer.cancelSummerOffering(req.user, req.params.id, req.body);
  res.json({ message: `${result.courseCode} is cancelled. ${result.refunded} student${result.refunded === 1 ? ' was' : 's were'} refunded to their wallet${result.refunded === 1 ? '' : 's'}.${result.note ? ` ${result.note}` : ''}`, ...result });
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
