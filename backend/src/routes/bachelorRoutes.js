// Sprint 3 bachelor topic selection (Bachleor.md). Parts B1 (cycles) and B2 (topic catalogue).
import { Router, raw } from 'express';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { ROLES } from '../constants/index.js';
import {
  getCycleById, getCycleTopics, getCycleTopicsExport, getStudentCycle, getStudentTopicById, getStudentTopics, getStudentTopicsExport, getCycles, getOptions, getTopicById, patchCycle, patchTopic, postCycle, postPublishCycle,
  postRestoreTopic, postTopic, postWithdrawTopic, removeCycle, removeTopic,
  getMyProposals, postProposal, patchMyProposal, postWithdrawMyProposal, getCycleProposals, getProposalById, patchProposalDecision,
  postRevokeProposal, getMyRanking, putMyRanking, getProposalOptions,
  getPreview, postRelease, getResults, getResultsExport, putAssignment, getMyAssignment, getStudentOverview, getImportTemplate, postImportTopics,
} from '../controllers/bachelorController.js';

const router = Router();
const STAFF = [ROLES.COORDINATOR, ROLES.ADMINISTRATOR];

router.use(requireAuth);

/**
 * @route   GET /api/bachelor/options
 * @desc    Form choices: the term a new cycle is for, active doctors / TAs, catalogue courses, limits
 * @access  Coordinator, Administrator
 */
router.get('/options', requireRole(...STAFF), getOptions);

/**
 * @route   GET /api/bachelor/cycles  |  GET /api/bachelor/cycles/:id
 * @desc    Bachelor cycles with their computed stage and counts (B1)
 * @access  Coordinator, Administrator (read-only for the Administrator)
 */
router.get('/cycles', requireRole(...STAFF), getCycles);
router.get('/cycles/:id', requireRole(...STAFF), getCycleById);

/**
 * @route   POST /api/bachelor/cycles  |  PATCH /api/bachelor/cycles/:id
 * @desc    Create the next term's cycle (as a draft) / change its dates and settings (B1)
 * @access  Coordinator
 */
router.post('/cycles', requireRole(ROLES.COORDINATOR), postCycle);
router.patch('/cycles/:id', requireRole(ROLES.COORDINATOR), patchCycle);

/**
 * @route   POST /api/bachelor/cycles/:id/publish  |  DELETE /api/bachelor/cycles/:id
 * @desc    Publish a draft cycle / delete a draft cycle with its topics (B1)
 * @access  Coordinator
 */
router.post('/cycles/:id/publish', requireRole(ROLES.COORDINATOR), postPublishCycle);
router.delete('/cycles/:id', requireRole(ROLES.COORDINATOR), removeCycle);

/**
 * @route   GET /api/bachelor/cycles/:id/topics  |  POST /api/bachelor/cycles/:id/topics
 * @desc    The cycle's topics (search, filters) / add a topic by hand (B2)
 * @access  Coordinator, Administrator
 */
router.get('/cycles/:id/topics', requireRole(...STAFF), getCycleTopics);
router.get('/cycles/:id/topics/export', requireRole(...STAFF), getCycleTopicsExport); // B4 .xlsx with the same filters
router.post('/cycles/:id/topics', requireRole(...STAFF), postTopic);

/**
 * @route   GET | PATCH | DELETE /api/bachelor/topics/:id, POST /api/bachelor/topics/:id/withdraw | /restore
 * @desc    One topic: read, edit (stage rules), delete a draft, withdraw (leaves every ranking), restore (B2)
 * @access  Coordinator, Administrator
 */
/**
 * @route   GET /api/bachelor/topics/import-template  |  POST /api/bachelor/cycles/:id/topics/import?status=draft|open
 * @desc    B3: the .xlsx template (with Supervisors and Courses sheets) / import topics from it, all or nothing
 * @access  Coordinator, Administrator
 */
router.get('/topics/import-template', requireRole(...STAFF), getImportTemplate); // before /topics/:id
router.post(
  '/cycles/:id/topics/import',
  requireRole(...STAFF),
  raw({ type: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/octet-stream'], limit: '2mb' }),
  postImportTopics,
);

router.get('/topics/:id', requireRole(...STAFF), getTopicById);
router.patch('/topics/:id', requireRole(...STAFF), patchTopic);
router.delete('/topics/:id', requireRole(...STAFF), removeTopic);
router.post('/topics/:id/withdraw', requireRole(...STAFF), postWithdrawTopic);
router.post('/topics/:id/restore', requireRole(...STAFF), postRestoreTopic);

/**
 * @route   GET /api/bachelor/student/cycle | /student/topics | /student/topics/export | /student/topics/:id
 * @desc    B1, B4: the student's cycle and eligibility; the open topics of their major (from the opening date),
 *          one topic with their grades in its recommended courses, and an .xlsx of what they see
 * @access  Student (eligible: normal CS/DMET semester 7, or advising with the project added for that term)
 */
router.get('/student/cycle', requireRole(ROLES.STUDENT), getStudentCycle);
router.get('/student/topics', requireRole(ROLES.STUDENT), getStudentTopics);
router.get('/student/topics/export', requireRole(ROLES.STUDENT), getStudentTopicsExport);
router.get('/student/topics/:id', requireRole(ROLES.STUDENT), getStudentTopicById);

/**
 * @route   GET|POST /api/bachelor/student/proposals, PATCH /student/proposals/:id, POST /student/proposals/:id/withdraw
 * @desc    B5: the student's own proposals; submit / edit / withdraw while the cycle is Open
 * @access  Student (eligible)
 */
router.get('/student/proposal-options', requireRole(ROLES.STUDENT), getProposalOptions);
router.get('/student/proposals', requireRole(ROLES.STUDENT), getMyProposals);
router.post('/student/proposals', requireRole(ROLES.STUDENT), postProposal);
router.patch('/student/proposals/:id', requireRole(ROLES.STUDENT), patchMyProposal);
router.post('/student/proposals/:id/withdraw', requireRole(ROLES.STUDENT), postWithdrawMyProposal);

/**
 * @route   GET|PUT /api/bachelor/student/ranking
 * @desc    B6: the student's ranking (up to rankCount topics, partial allowed) until the ranking deadline
 * @access  Student (eligible)
 */
router.get('/student/ranking', requireRole(ROLES.STUDENT), getMyRanking);
router.put('/student/ranking', requireRole(ROLES.STUDENT), putMyRanking);

/**
 * @route   GET /api/bachelor/cycles/:id/proposals, GET /proposals/:id, PATCH /proposals/:id/decision, POST /proposals/:id/revoke
 * @desc    B5: the Coordinator's review queue, one proposal, accept / reject (note required to reject), revoke (note required)
 * @access  Coordinator
 */
router.get('/cycles/:id/proposals', requireRole(ROLES.COORDINATOR), getCycleProposals);
router.get('/proposals/:id', requireRole(ROLES.COORDINATOR), getProposalById);
router.patch('/proposals/:id/decision', requireRole(ROLES.COORDINATOR), patchProposalDecision);
router.post('/proposals/:id/revoke', requireRole(ROLES.COORDINATOR), postRevokeProposal);

/**
 * @route   GET /cycles/:id/preview, POST /cycles/:id/release, GET /cycles/:id/results(/export), PUT /cycles/:id/assignments/:studentId
 * @desc    B7: preview the assignment, release now (after the ranking deadline), the results, manual changes (reason required)
 * @access  Coordinator
 */
router.get('/cycles/:id/preview', requireRole(ROLES.COORDINATOR), getPreview);
router.post('/cycles/:id/release', requireRole(ROLES.COORDINATOR), postRelease);
router.get('/cycles/:id/results', requireRole(ROLES.COORDINATOR), getResults);
router.get('/cycles/:id/results/export', requireRole(ROLES.COORDINATOR), getResultsExport);
router.put('/cycles/:id/assignments/:studentId', requireRole(ROLES.COORDINATOR), putAssignment);

/**
 * @route   GET /api/bachelor/student/assignment
 * @desc    B7: the student's topic after release (before it: the release date, or "delayed")
 * @access  Student
 */
router.get('/student/assignment', requireRole(ROLES.STUDENT), getMyAssignment);

/**
 * @route   GET /api/bachelor/students/:id
 * @desc    Decision 13: a student's ranking and proposal before release, then their topic (read-only)
 * @access  Advisor in the advising system (advising students), Coordinator
 */
router.get('/students/:id', requireRole(ROLES.ADVISOR, ROLES.COORDINATOR), getStudentOverview);

export default router;
