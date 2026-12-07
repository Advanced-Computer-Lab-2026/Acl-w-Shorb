// Sprint 3 bachelor topic selection (Bachleor.md). Parts B1 (cycles) and B2 (topic catalogue).
import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { ROLES } from '../constants/index.js';
import {
  getCycleById, getCycleTopics, getCycleTopicsExport, getStudentCycle, getStudentTopicById, getStudentTopics, getStudentTopicsExport, getCycles, getOptions, getTopicById, patchCycle, patchTopic, postCycle, postPublishCycle,
  postRestoreTopic, postTopic, postWithdrawTopic, removeCycle, removeTopic,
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

export default router;
