import * as E from '../constants/index.js';
import { Student, WalletTransaction } from '../models/index.js';
import httpError from '../utils/httpError.js';

function relatedLabel(transaction) {
  if (transaction.note) return transaction.note;

  const courseCodes = (transaction.extraHoursRequest?.courses || [])
    .map((course) => course.courseCode)
    .filter(Boolean);
  if (courseCodes.length) return `Extra-hours request · ${courseCodes.join(', ')}`;
  if (transaction.financialRecord?.reference) return transaction.financialRecord.reference;
  if (transaction.extraHoursRequest) return 'Extra-hours request';
  return 'Payment';
}

// GET /api/users/me/wallet. Wallet ownership always comes from the auth cookie.
// Req 89: the wallet belongs to advising students (extra-hours payments and refunds).
export async function getMyWallet(req, res) {
  const student = await Student.findById(req.user._id)
    .select('walletBalance studentType')
    .lean();
  if (!student) throw httpError(404, 'Student profile not found');
  if (student.studentType !== E.STUDENT_TYPES.ADVISING) throw httpError(403, 'Only advising students have a wallet');

  const transactions = await WalletTransaction.find({
    student: student._id,
    reason: { $in: [E.WALLET_TX_REASONS.REFUND, E.WALLET_TX_REASONS.PAYMENT] },
  })
    .select('type reason amount balanceAfter createdAt financialRecord extraHoursRequest reference note')
    .populate('financialRecord', 'reference')
    .populate('extraHoursRequest', 'courses.courseCode')
    .sort({ createdAt: -1, _id: -1 })
    .lean();

  res.json({
    balance: student.walletBalance ?? 0,
    transactions: transactions.map((transaction) => ({
      id: String(transaction._id),
      type: transaction.type,
      reason: transaction.reason,
      amount: transaction.amount,
      balanceAfter: transaction.balanceAfter,
      createdAt: transaction.createdAt,
      relatedLabel: relatedLabel(transaction),
      reference: transaction.reference || transaction.financialRecord?.reference || null,
    })),
  });
}
