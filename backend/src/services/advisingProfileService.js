/**
 * Req 59: an advising student's advising reasons, system-calculated credit-hour allowance, schedule status
 * and bachelor-project eligibility. Also loads the shared "advising context" (student, term, transcript,
 * mandatory courses, latest schedule, policy numbers) that R60, R63 and R64 build on.
 */
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import {
  Course, CourseAttempt, CourseOffering, DEFAULT_SETTINGS, ExtraHoursRequest, MandatoryCourseRemovalRequest, Program, Schedule,
  Setting, SlotChangeRequest, Student,
} from '../models/index.js';
import httpError from '../utils/httpError.js';
import { resolveTerm } from './termService.js';
import { deriveWorkflow } from './workflowService.js';
import { requestContext } from './workflowDashboardService.js';
import { assertStudentDirectoryAccess } from './studentAccess.js';
import {
  DEFAULT_BACHELOR_RULES, bachelorEligibility, creditAllowance, creditSummary, deriveAdvisingReasons,
  isOnProbation, liveItems, mandatoryCandidates,
} from './advisingRules.js';
import { bachelorSeasonTerms, draftCompanions, registrationView } from './bachelorProjectService.js';

const POLICY_KEYS = [
  'creditHours.standardAllowance', 'creditHours.probationReductionPercent', 'gpa.probationThreshold',
  'graduation.deferralCompletedHoursThreshold', 'bachelor.maxCompanionCore', 'bachelor.maxCompanionHuma',
];

/** Policy numbers from the settings collection, falling back to DEFAULT_SETTINGS (models/Setting.js). */
export async function loadPolicy(session = null) {
  const stored = await Setting.find({ key: { $in: POLICY_KEYS } }).session(session).lean();
  const value = (key) => (stored.find((s) => s.key === key) ?? DEFAULT_SETTINGS.find((s) => s.key === key)).value;
  const maxCore = value('bachelor.maxCompanionCore');
  const maxHumanities = value('bachelor.maxCompanionHuma');
  return {
    bands: value('creditHours.standardAllowance'),
    reductionPercent: value('creditHours.probationReductionPercent'),
    probationThreshold: value('gpa.probationThreshold'),
    deferralThreshold: value('graduation.deferralCompletedHoursThreshold'),
    // Req 60: "up to four courses with the project: at most two core and two humanities".
    companionLimits: { maxCore, maxHumanities, maxTotal: maxCore + maxHumanities },
  };
}

/** The student's newest advising schedule in the term (same order as the extra-hours flow uses). */
export function latestAdvisingSchedule(studentId, termId, session = null) {
  return Schedule.findOne({ student: studentId, term: termId, kind: E.SCHEDULE_KINDS.ADVISING })
    .sort({ revision: -1, updatedAt: -1, _id: -1 })
    .session(session);
}

/** Loads an advising student or throws 400 / 404 / 409. */
export async function findAdvisingStudent(studentId, session = null) {
  if (!mongoose.isValidObjectId(studentId)) throw httpError(400, 'Invalid student ID');
  const student = await Student.findById(studentId).populate('assignedAdvisor', 'fullName email').session(session).lean();
  if (!student) throw httpError(404, 'Student not found');
  return student;
}

export function assertIsAdvising(student) {
  if (student.studentType !== E.STUDENT_TYPES.ADVISING) {
    throw httpError(409, `${student.fullName} is a normal student; advising details apply to advising students only.`);
  }
}

/** The student's curriculum (their major + common courses): no electives, no bachelor project. */
/** Ids of every bachelor project course (Req 59, 60): used to tell whether the student already passed one. */
export function bachelorProjectCourseIds(session = null) {
  return Course.find({ isBachelorProject: true }).distinct('_id').session(session);
}

export function curriculumFor(major, session = null) {
  const majors = major === E.MAJORS.UNDECLARED ? ['ALL'] : ['ALL', major];
  return Course.find({
    isArchived: { $ne: true },
    isBachelorProject: { $ne: true },
    courseType: { $ne: E.COURSE_TYPES.ELECTIVE },
    'placements.major': { $in: majors },
  }).select('code name creditHours courseType discipline placements').session(session).lean();
}

/**
 * Everything the advising endpoints need for one student and term. `schedule` is a Mongoose document
 * (so services can modify and save it with optimistic concurrency) or null.
 */
export async function loadAdvisingContext(studentId, termId, { session = null, user = null } = {}) {
  const student = await findAdvisingStudent(studentId, session);
  // Directory scope first (an Advisor gets 403 for a normal student), then the advising-only check.
  if (user) assertStudentDirectoryAccess(user, student);
  assertIsAdvising(student);
  const term = await resolveTerm(termId);
  const [policy, attempts, approvedRemovalCourseIds, pendingRemovals, schedule, offerings, program] = await Promise.all([
    loadPolicy(session),
    CourseAttempt.find({ student: student._id }).session(session).lean(),
    // Approved removals apply to the term they were requested for (Req 64, 69).
    MandatoryCourseRemovalRequest.distinct('course', {
      student: student._id, term: term._id, 'decision.status': E.DECISION_STATUS.APPROVED,
    }).session(session),
    MandatoryCourseRemovalRequest.find({
      student: student._id, term: term._id, 'decision.status': E.DECISION_STATUS.PENDING,
    }).select('course courseCode reason createdAt').session(session).lean(),
    latestAdvisingSchedule(student._id, term._id, session),
    CourseOffering.find({ term: term._id, status: E.PUBLICATION_STATUS.PUBLISHED }).select('course').session(session).lean(),
    Program.findOne({ major: student.major }).session(session).lean(),
  ]);
  const isProbation = isOnProbation(student, policy.probationThreshold);
  const allowance = creditAllowance({ currentSemester: student.currentSemester, isProbation }, policy);
  return {
    student,
    term,
    policy,
    program,
    attempts,
    isProbation,
    allowance,
    schedule,
    pendingRemovals,
    approvedRemovalCourseIds: approvedRemovalCourseIds.map(String),
    mandatory: mandatoryCandidates(attempts, approvedRemovalCourseIds),
    offeredCourseIds: new Set(offerings.map((o) => String(o.course))),
    offeringByCourse: new Map(offerings.map((o) => [String(o.course), o._id])),
  };
}

const termView = (term) => ({
  id: term._id,
  name: term.name,
  season: term.season,
  academicYear: term.academicYear,
  advisingDeadline: term.advisingDeadline,
  advisingOpen: term.isBeforeAdvisingDeadline(),
});

export const scheduleSummaryView = (schedule, allowance) => (schedule ? {
  id: schedule._id,
  state: schedule.state,
  revision: schedule.revision,
  courseCount: liveItems(schedule).length,
  updatedAt: schedule.updatedAt,
  credit: creditSummary(schedule, allowance),
} : null);

/** GET /api/students/:id/advising-profile (Req 59). Advisor / Coordinator / Administrator. */
export async function getAdvisingProfile(user, studentId, termId) {
  const ctx = await loadAdvisingContext(studentId, termId, { user });
  const { student, term, schedule, policy, allowance } = ctx;

  const [curriculum, pendingSlotChange, extraHours] = await Promise.all([
    curriculumFor(student.major),
    SlotChangeRequest.exists({ student: student._id, term: term._id, status: E.SLOT_CHANGE_STATUS.PENDING }),
    ExtraHoursRequest.find({ student: student._id, term: term._id })
      .select('student requestedBy decision settlement createdAt updatedAt').lean(),
  ]);
  const baseWorkflow = deriveWorkflow(student, term._id, {
    schedule: schedule ? schedule.toObject() : null,
    pendingSlotChange: Boolean(pendingSlotChange),
    pendingRemoval: ctx.pendingRemovals.length > 0,
  });
  // Req 59: reuse the dashboard's existing extra-hours decision/settlement mapping.
  const extraContext = requestContext(String(student._id), {
    slotChanges: [], mandatoryRemovals: [], extraHours, exitExams: [], graduationPlans: [],
  });
  const workflow = {
    ...baseWorkflow,
    status: extraContext.statusOverride || baseWorkflow.status,
    blockingStep: extraContext.blockingStep || baseWorkflow.blockingStep,
    pendingRequestTypes: [...new Set([...baseWorkflow.pendingRequestTypes, ...extraContext.pendingRequestTypes])],
  };
  const rules = { ...DEFAULT_BACHELOR_RULES, ...(ctx.program?.bachelorEligibility || {}) };
  const eligibility = bachelorEligibility({
    student, attempts: ctx.attempts, curriculumCourses: curriculum, rules, isProbation: ctx.isProbation, // Req 59, 60
    bachelorProjectCourseIds: await bachelorProjectCourseIds(),
  });
  const projectItem = liveItems(schedule).find((i) => i.source === E.SCHEDULE_ITEM_SOURCES.BACHELOR_PROJECT);
  const mandatoryHours = ctx.mandatory.reduce((sum, c) => sum + (c.creditHours || 0), 0);

  return {
    student: {
      id: student._id,
      studentId: student.studentId,
      fullName: student.fullName,
      email: student.email,
      major: student.major,
      currentSemester: student.currentSemester,
      gpa: student.gpa ?? null,
      completedCreditHours: student.completedCreditHours ?? 0,
      academicStanding: ctx.isProbation ? E.ACADEMIC_STANDING.PROBATION : E.ACADEMIC_STANDING.GOOD,
      enrollmentStatus: student.enrollmentStatus,
      assignedAdvisor: student.assignedAdvisor
        ? { id: student.assignedAdvisor._id, fullName: student.assignedAdvisor.fullName, email: student.assignedAdvisor.email }
        : null,
    },
    term: termView(term),
    advisingReasons: deriveAdvisingReasons(student, ctx.attempts, { isProbation: ctx.isProbation }),
    creditAllowance: {
      semester: student.currentSemester,
      defined: allowance.defined,
      standardHours: allowance.standardHours,
      isProbation: ctx.isProbation,
      probationThreshold: policy.probationThreshold,
      probationReductionPercent: allowance.reductionPercent,
      allowance: allowance.allowance,
      // Req 59, 83: probation students cannot receive an increase.
      canReceiveExtraHours: !ctx.isProbation,
      approvedExtraHours: schedule?.credit?.approvedExtraHours || 0,
      ...(allowance.message ? { message: allowance.message } : {}),
    },
    scheduleStatus: {
      status: workflow.status,
      label: E.WORKFLOW_STATUS_LABELS[workflow.status] || workflow.status,
      blockingStep: workflow.blockingStep,
      pendingRequestTypes: workflow.pendingRequestTypes,
      schedule: scheduleSummaryView(schedule, allowance.allowance),
    },
    mandatoryCourses: {
      count: ctx.mandatory.length,
      totalHours: mandatoryHours,
      courses: ctx.mandatory.map((c) => ({
        // Priority order (Req 61, 63): by the course's semester, lowest first, failed and unattended mixed.
        courseId: c.courseId, code: c.courseCode, name: c.courseName, creditHours: c.creditHours, result: c.result,
        kind: c.kind, semester: c.semester, priority: c.priority, latestAttempt: c.latestAttempt,
        offeredThisTerm: ctx.offeredCourseIds.has(c.courseId),
      })),
    },
    bachelorProject: {
      ...eligibility,
      companionLimits: policy.companionLimits, // Req 60
      inSchedule: projectItem ? { courseCode: projectItem.courseCode, season: projectItem.bachelorProjectSeason } : null,
      // Req 60: the draft's other courses against the companion limits, the Winter / Spring terms the project
      // would go in, and a registration for a later term.
      companions: await draftCompanions(schedule, policy.companionLimits),
      seasons: await bachelorSeasonTerms(term),
      registration: await registrationView(student.bachelorProjectRegistration),
    },
  };
}
