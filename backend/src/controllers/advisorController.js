// Reqs 11-13: Coordinator adds / removes an advisor by GUC email, and the advisor is emailed.
import * as E from '../constants/index.js';
import { User } from '../models/User.js';
import httpError from '../utils/httpError.js';
import { sendAdvisorMembershipEmail } from '../services/emailService.js';

function readAdvisorEmail(value) {
    const email = String(value ?? '').trim().toLowerCase();
    if (!email) throw httpError(400, 'Email is required');
    if (!email.endsWith(E.EMAIL_DOMAINS.STAFF)) {
        throw httpError(400, `Email must end in ${E.EMAIL_DOMAINS.STAFF}`);
    }
    return email;
}

async function findAdvisor(email, { allowInactive = false } = {}) {
    const advisor = await User.findOne({ email, role: E.ROLES.ADVISOR });
    if (!advisor) throw httpError(404, 'No advisor found with this email');
    if (!allowInactive && advisor.accountStatus === E.ACCOUNT_STATUS.INACTIVE) {
        throw httpError(400, 'This advisor account is deactivated');
    }
    return advisor;
}

// Req 13: emails the advisor about the change that was just saved.
// A failed email must never undo the add/remove, so errors are only logged.
async function notifyAdvisor(advisor, action) {
    const history = advisor.advising.history;
    const entry = history[history.length - 1];
    try {
        await sendAdvisorMembershipEmail(advisor, action);
        entry.emailNotifiedAt = new Date();
        await advisor.save();
    } catch (err) {
        console.error(`Could not email ${advisor.email}:`, err.message);
    }
}

// GET /api/advisors — every advisor account, for pickers such as the student directory's advisor
// filter (Req 52) and assigning advisors (Req 14). inAdvising = member of the advising system (Req 11).
export async function listAdvisors(req, res) {
  const advisors = await User.find({ role: E.ROLES.ADVISOR })
    .select('fullName email department accountStatus advising.isMember')
    .sort({ fullName: 1 })
    .lean();
  res.json({
    advisors: advisors.map((a) => ({
      id: a._id,
      fullName: a.fullName,
      email: a.email,
      department: a.department,
      accountStatus: a.accountStatus,
      inAdvising: Boolean(a.advising?.isMember),
    })),
  });
}

// GET /api/advisors/lookup?email=...  → shows the advisor's full name for a valid email
export async function lookupAdvisor(req, res) {
    const advisor = await findAdvisor(readAdvisorEmail(req.query.email));
    res.json({
        fullName: advisor.fullName,
        email: advisor.email,
        alreadyMember: Boolean(advisor.advising?.isMember),
    });
}

// POST /api/advisors  { email }  → adds the advisor to the advising system
export async function addAdvisor(req, res) {
    const advisor = await findAdvisor(readAdvisorEmail(req.body.email));
    if (advisor.advising?.isMember) throw httpError(409, 'This advisor is already in the advising system');

    advisor.advising.isMember = true;
    advisor.advising.history.push({ action: 'added', by: req.user._id });
    await advisor.save();

    await notifyAdvisor(advisor, 'added');

    res.status(201).json({ message: `${advisor.fullName} was added as an advisor`, advisor });
}

// DELETE /api/advisors/:email  → removes the advisor from the advising system (Req 12)
// Only flips isMember and logs the event. Nothing is deleted, so past schedule activity stays intact.
export async function removeAdvisor(req, res) {
    const advisor = await findAdvisor(readAdvisorEmail(req.params.email), { allowInactive: true });
    if (!advisor.advising?.isMember) throw httpError(409, 'This advisor is not in the advising system');

    advisor.advising.isMember = false;
    advisor.advising.history.push({ action: 'removed', by: req.user._id });
    await advisor.save();

    await notifyAdvisor(advisor, 'removed');

    res.json({ message: `${advisor.fullName} was removed from the advising system`, advisor });
}
