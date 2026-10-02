import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import { User } from '../models/User.js';
import httpError from '../utils/httpError.js';

// GET /api/users/me — Req 4: return only the authenticated user's profile.
export async function getMyProfile(req, res) {
	const user = req.user;

	if (user.role === 'student') {
		await user.populate({
			path: 'assignedAdvisor',
			select: 'fullName email role',
		});

		return res.json({
			fullName: user.fullName,
			email: user.email,
			role: user.role,
			accountStatus: user.accountStatus,
			studentId: user.studentId,
			studentType: user.studentType,
			faculty: user.faculty,
			major: user.major,
			currentSemester: user.currentSemester,
			enrollmentStatus: user.enrollmentStatus,
			academicStanding: user.academicStanding,
			gpa: user.gpa,
			completedCreditHours: user.completedCreditHours,
			assignedAdvisor: user.assignedAdvisor
				? {
					fullName: user.assignedAdvisor.fullName,
					email: user.assignedAdvisor.email,
					role: user.assignedAdvisor.role,
				}
				: null,
			scheduleStatus: user.workflow
				? {
					status: user.workflow.status,
					blockingStep: user.workflow.blockingStep,
					updatedAt: user.workflow.updatedAt,
				}
				: null,
		});
	}

	return res.json({
		fullName: user.fullName,
		email: user.email,
		role: user.role,
		accountStatus: user.accountStatus,
		title: user.title,
		department: user.department,
		advising: user.advising
			? { isMember: user.advising.isMember }
			: null,
	});
}

// GET /api/users/students/search — Search students by fullName, email, or studentId
export async function searchStudents(req, res) {
    try {
        const { q } = req.query;

        if (!q || !q.trim()) {
            return res.json({ students: [] });
        }

        const allowedRoles = ['ADVISOR', 'COORDINATOR', 'ADMINISTRATOR', 'advisor', 'coordinator', 'administrator'];
        if (!allowedRoles.includes(req.user.role)) {
            return res.status(403).json({ message: 'Permission denied.' });
        }

        const queryRegex = new RegExp(q.trim(), 'i');

        // Search for users with the 'student' role matching fullName, email, or studentId
        const students = await User.find({
            role: { $in: ['student', 'STUDENT'] },$or: [
                { fullName: queryRegex },
                { email: queryRegex },
                { studentId: queryRegex },
            ],
        })
        .select('_id fullName email studentId major studentType faculty isAdvising')
        .limit(10)
        .lean();

        // Format search output for frontend consumer components
        const formattedStudents = students.map((s) => ({
            _id: s._id,
            fullName: s.fullName,
            email: s.email,
            studentId: s.studentId,
            major: s.major,
            faculty: s.faculty,
            isAdvising: s.studentType === 'advising' || Boolean(s.isAdvising),
        }));

        res.json({ students: formattedStudents });
    } catch (error) {
        console.error(`[searchStudents] Error: ${error.message}`);
        res.status(500).json({ message: 'An error occurred while searching for students.' });
    }
}
// PATCH /api/users/:id/status  { status: 'active' | 'inactive' } — Req 10 (Administrator only)
// Only flips accountStatus. Nothing is deleted, so academic, scheduling and audit history stays.
export async function updateAccountStatus(req, res) {
	const { id } = req.params;
	const { status } = req.body;

	if (!mongoose.isValidObjectId(id)) throw httpError(400, 'Invalid user id');
	if (!Object.values(E.ACCOUNT_STATUS).includes(status)) {
		throw httpError(400, `Status must be one of: ${Object.values(E.ACCOUNT_STATUS).join(', ')}`);
	}
	if (String(req.user._id) === id) {
		throw httpError(400, 'You cannot change the status of your own account');
	}

	const user = await User.findById(id);
	if (!user) throw httpError(404, 'User not found');
	if (user.accountStatus === status) throw httpError(409, `Account is already ${status}`);

	user.accountStatus = status;
	user.accountStatusChangedAt = new Date();
	user.accountStatusChangedBy = req.user._id;
	await user.save();

	res.json({
		message: `Account ${status === E.ACCOUNT_STATUS.ACTIVE ? 'activated' : 'deactivated'}`,
		user,
	});
}
