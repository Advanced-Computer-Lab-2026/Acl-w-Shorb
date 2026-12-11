/**
 * Seeds MongoDB with mock data (see ./data.js).
 *
 *   npm run seed         WIPES every app collection, then inserts the mock data
 *   npm run seed:check   builds + validates every document, touches no database
 *
 * Seeded accounts share one password: SEED_PASSWORD from .env, or "Password123!".
 * A student in data.js may set its own `password` instead.
 *
 * Besides the Mongoose schema validation, the build checks the business rules the API enforces
 * (offering publish rules, template and schedule clashes, seats, prerequisites, credit hours,
 * wallet balances), so the seed never contains data the app would reject.
 */
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import connectDB from '../config/db.js';
import models, {
  AcademicTerm, Course, CourseAttempt, CourseOffering, ExitExamRequest, ExtraHoursRequest, FinancialRecord, GraduationPlan, Instructor,
  MandatoryCourseRemovalRequest, Notification, Program, Schedule,
  ScheduleActivity, ScheduleGroup, SchedulingPreference, Section, Setting, SlotChangeRequest, Staff, Student,
  SwapRequest, TermStanding, WalletTransaction, DEFAULT_SETTINGS, syncAllIndexes,
} from '../models/index.js';
import { buildCourseSignature } from '../models/_shared.js';
import * as E from '../constants/index.js';
import * as data from './data.js';
import { buildHistory } from './history.js';
import { buildBachelorSeed } from './bachelor.js';
import { passwordProblems } from '../utils/password.js';
import personSnapshot from '../utils/personSnapshot.js';
import { findClashes } from '../utils/timetable.js';
import { neighbourGapProblems } from '../utils/termRules.js';
import {
  effectiveInstructor, findResourceConflicts, instructorProblems, meetingCountProblem, missingComponents,
  sectionLabel, tutorialOnlyProblem,
} from '../services/courseOfferingRules.js';
import { cohortName, placementName, templateLabel } from '../services/scheduleGroupService.js';
import { mandatoryCandidates, removalReasonProblems } from '../services/advisingRules.js';
import { nextTerms, validatePlan } from '../services/graduationPlanService.js';
import { collectScheduleValidationIssues } from '../services/scheduleValidationService.js';
import { effectiveDeadline } from '../utils/devDeadlines.js';

const DRY_RUN = process.argv.includes('--dry-run');
const PASSWORD = process.env.SEED_PASSWORD || 'Password123!';
const COMPONENTS = E.values(E.COMPONENT_TYPES);
const HOUR = 60 * 60 * 1000;

const setting = (key) => DEFAULT_SETTINGS.find((s) => s.key === key).value;

// Seeded passwords must follow the same rules as a password reset.
function checkPassword(password, owner) {
  const problems = passwordProblems(password);
  if (problems.length) throw new Error(`Seed password for ${owner} must contain ${problems.join(', ')}`);
}

// Collects rule violations so one dry run reports all of them.
function assertNone(problems, what) {
  if (problems.length) throw new Error(`Seed ${what} break the app's rules:\n  ${problems.join('\n  ')}`);
}

/** Req 59: standard allowance for the semester, 25% less (rounded up) on probation. */
function creditAllowance(student) {
  const band = setting('creditHours.standardAllowance')
    .find((b) => student.currentSemester >= b.fromSemester && student.currentSemester <= b.toSemester);
  if (!band) return null;
  if (student.academicStanding !== E.ACADEMIC_STANDING.PROBATION) return band.hours;
  return Math.ceil(band.hours * (1 - setting('creditHours.probationReductionPercent') / 100));
}

async function buildDocuments() {
  checkPassword(PASSWORD, 'all seeded accounts (SEED_PASSWORD)');
  [...data.advisingStudents, ...data.normalStudents].forEach((s) => s.password && checkPassword(s.password, s.email || s.fullName));
  const passwordHash = await bcrypt.hash(PASSWORD, 10);
  const hashFor = async (password) => (password ? bcrypt.hash(password, 10) : passwordHash);
  const now = new Date();
  const hoursAgo = (h) => new Date(now.getTime() - h * HOUR);
  // ... except swaps and slot changes, which can only happen while their deadline is open (Req 16).
  // Once the deadline has passed, their sample times count back from the deadline instead of from now.
  const hoursBefore = (deadline) => (h) => new Date(Math.min(now.getTime(), deadline.getTime()) - h * HOUR);
  /** Problem text if `at` is outside the term's open window for an action (term start to its deadline). */
  const outsideWindow = (at, termDoc, deadline, what) => (
    at < termDoc.termStart || at > deadline ? `${what} must fall between the term start and the deadline (Req 16)` : null);

  const settings = DEFAULT_SETTINGS.map((s) => new Setting(s));
  const programs = data.programs.map((p) => new Program(p));
  const term = new AcademicTerm(data.currentTerm);
  // Extra terms (Req 16, 17): one past, one upcoming. Neither is current.
  const testTerms = (data.testTerms || []).map((t) => new AcademicTerm(t));
  // Terms are validated one by one by the model; the gap between neighbours needs them all (Req 16).
  const termInfo = [term, ...testTerms].map((t) => ({
    name: `${t.season[0].toUpperCase()}${t.season.slice(1)} ${t.academicYear}`, season: t.season, termStart: t.termStart, termEnd: t.termEnd,
  }));
  assertNone(termInfo.flatMap((t, i) => neighbourGapProblems(t, termInfo.filter((_, j) => j !== i))
    .map((p) => `${t.name}: ${p.message}`)), 'academic terms');

  // Courses: create first so every course has an _id, then resolve prerequisite codes.
  const courses = data.courses.map(({ prerequisiteCodes, ...c }) => new Course(c));
  const courseByCode = new Map(courses.map((c) => [c.code.toUpperCase(), c]));
  const courseOf = (code) => {
    const course = courseByCode.get(code.toUpperCase());
    if (!course) throw new Error(`Seed: unknown course "${code}"`);
    return course;
  };
  data.courses.forEach(({ code, prerequisiteCodes }, i) => {
    courses[i].prerequisites = prerequisiteCodes.map((p) => {
      if (!courseByCode.has(p.toUpperCase())) throw new Error(`${code}: unknown prerequisite "${p}"`);
      return courseOf(p)._id;
    });
  });

  /* ---------------------------------------------------------------- */
  /* Staff and instructors                                             */
  /* ---------------------------------------------------------------- */
  const staffDoc = (person, role, isAdvisingMember = false) => new Staff({
    ...person,
    role,
    passwordHash,
    advising: {
      isMember: isAdvisingMember,
      history: isAdvisingMember ? [{ action: 'added', at: now }] : [],
    },
  });
  const coordinator = staffDoc(data.coordinator, E.ROLES.COORDINATOR);
  const administrator = staffDoc(data.administrator, E.ROLES.ADMINISTRATOR);
  const advisors = data.advisors.map((a) => {
    const advisor = staffDoc(a, E.ROLES.ADVISOR, true);
    advisor.advising.history[0].by = coordinator._id;
    return advisor;
  });
  // Advisor accounts outside the advising system, for Req 11 "add advisor".
  const otherAdvisors = (data.advisorsOutsideAdvising || []).map((a) => staffDoc(a, E.ROLES.ADVISOR, false));

  // Doctors and TAs (Req 22, 25): assignable to slots only, never able to log in.
  const instructors = [
    ...data.doctors.map((d) => new Instructor({ ...d, kind: E.INSTRUCTOR_KINDS.DOCTOR })),
    ...data.tas.map((t) => new Instructor({ ...t, kind: E.INSTRUCTOR_KINDS.TA })),
    ...data.visitingStaff.doctors.map((d) => new Instructor({ ...d, kind: E.INSTRUCTOR_KINDS.DOCTOR })),
    ...data.visitingStaff.tas.map((t) => new Instructor({ ...t, kind: E.INSTRUCTOR_KINDS.TA })),
  ];
  const instructorByEmail = new Map(instructors.map((i) => [i.email, i]));
  // Same shape the offering service stores on offerings and slots.
  const instructorRef = (email) => {
    const doc = instructorByEmail.get(email);
    if (!doc) throw new Error(`Seed: no doctor or TA has the email "${email}"`);
    return { instructorId: doc._id, kind: doc.kind, fullName: doc.fullName, email: doc.email };
  };

  /* ---------------------------------------------------------------- */
  /* Students and transcripts                                          */
  /* ---------------------------------------------------------------- */
  const probationThreshold = setting('gpa.probationThreshold');
  const attempts = [];
  const standings = [];
  const attemptsByStudent = new Map(); // student _id -> attempt data (for prerequisite checks)
  const addHistory = (spec, student) => {
    const history = buildHistory({ spec, student, courses, current: data.currentTerm, probationThreshold });
    attempts.push(...history.attempts.map((a) => new CourseAttempt(a)));
    standings.push(...history.standings.map((t) => new TermStanding(t)));
    attemptsByStudent.set(String(student._id), history.attempts);
    student.set(history.summary);
  };
  // Courses whose latest attempt is failed / unattended (Req 61 mandatory candidates).
  const mandatoryCodes = (student) => {
    const latest = new Map();
    (attemptsByStudent.get(String(student._id)) || [])
      .filter((a) => a.result !== E.ATTEMPT_RESULTS.IN_PROGRESS)
      .forEach((a) => latest.set(a.courseCode.toUpperCase(), a));
    return [...latest.values()]
      .filter((a) => [E.ATTEMPT_RESULTS.FAILED, E.ATTEMPT_RESULTS.UNATTENDED].includes(a.result))
      .map((a) => a.courseCode.toUpperCase());
  };
  const studentProblems = [];

  const advisingSpecs = [...data.advisingStudents, ...(data.bachelorAdvisingStudents || [])];
  const students = await Promise.all(advisingSpecs.map(async (spec) => {
    const {
      advisor, previousAdvisor, fullName, targetGpa, password, email, historyCases, uniformGrades, bachelorRegistration, ...s
    } = spec;
    const advisorId = advisor == null ? null : advisors[advisor]._id;
    const [first, last] = fullName.toLowerCase().split(' ');
    // Req 14: a reassignment closes the old entry and keeps it in the history.
    const reassignedAt = previousAdvisor && hoursAgo(previousAdvisor.unassignedHoursAgo);
    const advisorHistory = [
      ...(previousAdvisor ? [{
        advisor: advisors[previousAdvisor.advisor]._id,
        assignedAt: previousAdvisor.assignedAt,
        assignedBy: coordinator._id,
        unassignedAt: reassignedAt,
        unassignedBy: coordinator._id,
      }] : []),
      ...(advisorId ? [{ advisor: advisorId, assignedAt: reassignedAt || now, assignedBy: coordinator._id }] : []),
    ];
    const student = new Student({
      ...s,
      fullName,
      email: email || `${first}.${last}@student.guc.edu.eg`,
      passwordHash: await hashFor(password),
      studentType: E.STUDENT_TYPES.ADVISING,
      faculty: E.FACULTIES.MET,
      assignedAdvisor: advisorId,
      advisorHistory,
      transfer: s.transfer && { ...s.transfer, transferredAt: now },
      workflow: {
        term: term._id,
        status: E.WORKFLOW_STATUS.NOT_STARTED,
        blockingStep: E.BLOCKING_STEPS.BUILD_DRAFT,
        pendingRequestTypes: [],
        updatedAt: now,
      },
    });

    // GPA, completed hours and standing come from the generated transcript, and the
    // 'probation' advising reason follows the calculated standing.
    addHistory(spec, student);
    const otherReasons = s.advisingReasons.filter((r) => r !== E.ADVISING_REASONS.PROBATION);
    student.advisingReasons = student.academicStanding === E.ACADEMIC_STANDING.PROBATION
      ? [E.ADVISING_REASONS.PROBATION, ...otherReasons]
      : otherReasons;
    if (!student.advisingReasons.length) studentProblems.push(`${fullName} is an advising student without an advising reason (Req 59)`);
    return student;
  }));

  // Normal students: no advisor, no wallet. A transcript is generated only when targetGpa is given.
  // Workflow stays empty until they are placed in a schedule group (Req 30, below).
  const normalSpecs = [...data.normalStudents, ...(data.testNormalStudents || []), ...(data.bachelorNormalStudents || [])];
  const normalStudents = await Promise.all(normalSpecs.map(async (spec) => {
    const {
      password, targetGpa, uniformGrades, historyCases, advisor, advisingReasons, walletBalance, ...s
    } = spec;
    if (advisor != null || advisingReasons?.length || walletBalance) {
      studentProblems.push(`${spec.fullName}: only advising students have an advisor, advising reasons or a wallet balance`);
    }
    const student = new Student({
      ...s,
      passwordHash: await hashFor(password),
      studentType: E.STUDENT_TYPES.NORMAL,
      faculty: E.FACULTIES.MET,
    });
    if (targetGpa != null) addHistory(spec, student);
    // A failed / unattended course or probation is an advising reason (Req 59).
    if (mandatoryCodes(student).length || student.academicStanding === E.ACADEMIC_STANDING.PROBATION) {
      studentProblems.push(`${spec.fullName} has failed/unattended courses or is on probation, so must be an advising student`);
    }
    return student;
  }));
  assertNone(studentProblems, 'students');
  const allStudents = [...students, ...normalStudents];
  const studentById = new Map(allStudents.map((s) => [s.studentId, s]));
  const studentOf = (studentId) => {
    const s = studentById.get(studentId);
    if (!s) throw new Error(`Seed: no student has the ID "${studentId}"`);
    return s;
  };

  const users = [coordinator, administrator, ...advisors, ...otherAdvisors, ...allStudents];
  const userByEmail = new Map(users.map((u) => [u.email, u]));

  /* ---------------------------------------------------------------- */
  /* Extra-hours history: payments, attempts, deferrals and reversals   */
  /* (Req 83-102), and the wallet movements it caused (Req 89)         */
  /* ---------------------------------------------------------------- */
  const walletProblems = [];
  const coordinatorSnap = personSnapshot(coordinator);
  const studentSnap = (s) => ({ ...personSnapshot(s), role: E.ROLES.STUDENT });
  const extraHoursRequests = [];
  const financialRecords = [];
  const walletEvents = []; // { at, student, type, reason, amount, record, request, reference }
  const extraHoursSemester = new Map(); // request -> the student's semester in that term
  (data.extraHoursHistory || []).forEach((spec, i) => {
    const student = studentOf(spec.studentId);
    const fail = (message) => walletProblems.push(`${spec.studentId} ${spec.course}: ${message}`);
    const termDoc = testTerms.find((t) => t.academicYear === spec.term.academicYear && t.season === spec.term.season);
    if (!termDoc) { fail('term must be one of the testTerms'); return; }
    if (student.studentType !== E.STUDENT_TYPES.ADVISING) fail('extra hours are for advising students (Req 83)');
    const course = courseOf(spec.course);
    if (!course.offeringSeasons.includes(termDoc.season)) fail(`${course.code} is not offered in ${termDoc.season}`);
    const history = attemptsByStudent.get(String(student._id)) || [];
    const before = history.filter((a) => a.semesterNumber < spec.semester);
    if (before.some((a) => a.courseCode === course.code && a.result === E.ATTEMPT_RESULTS.PASSED)) fail('course was already passed');
    // Req 83 rules, as they stood in that term.
    const standing = standings.find((t) => String(t.student) === String(student._id) && t.semesterNumber === spec.semester - 1);
    const isProbation = standing?.standing === E.ACADEMIC_STANDING.PROBATION;
    if (isProbation) fail('probation students can never get extra hours (Req 59, 83)');
    const standardAllowance = creditAllowance({ currentSemester: spec.semester, academicStanding: standing?.standing });
    const maxTotalHours = Math.min(setting('creditHours.maxTotal'), standardAllowance + setting('creditHours.maxExtraIfNotGraduating'));
    const resultingTotalHours = spec.scheduledHours + course.creditHours;
    if (resultingTotalHours <= standardAllowance) fail('the schedule is within the allowance, so these are not extra hours');
    if (resultingTotalHours > maxTotalHours) fail(`${resultingTotalHours} hours is over the ${maxTotalHours}-hour limit (Req 83)`);
    const isRepeated = before.some((a) => a.courseCode === course.code);
    const pricePerHour = setting(isRepeated ? 'pricing.repeatedCoursePerHour' : 'pricing.newCoursePerHour');
    const amount = course.creditHours * pricePerHour;
    const advisorSnap = personSnapshot(advisors[spec.advisor]);
    const ref = String(i + 1).padStart(3, '0');

    const request = new ExtraHoursRequest({
      term: termDoc._id,
      student: student._id,
      studentSnapshot: studentSnap(student),
      requestedBy: advisorSnap,
      courses: [{
        course: course._id, courseCode: course.code, courseName: course.name, creditHours: course.creditHours, isRepeated, pricePerHour,
      }],
      eligibility: {
        standardAllowance,
        isProbation,
        graduatingWithinOneYear: false,
        maxTotalHours,
        resultingTotalHours,
        passed: true,
        checks: [
          { rule: 'probation_blocked', passed: true, message: 'Not on probation' },
          { rule: 'plus_3_rule', passed: true, message: `${resultingTotalHours} of at most ${maxTotalHours} hours` },
          { rule: 'max_34_hours', passed: true },
        ],
      },
      decision: { status: E.DECISION_STATUS.APPROVED, decidedBy: coordinatorSnap, decidedAt: spec.approvedAt },
      createdAt: spec.requestedAt,
    });
    extraHoursSemester.set(request, spec.semester);
    if (spec.deferral) {
      const voided = spec.deferral.status === E.FINANCIAL_RECORD_STATUS.VOIDED;
      const record = new FinancialRecord({
        kind: E.FINANCIAL_RECORD_KINDS.DEFERRED_CHARGE,
        reference: spec.deferral.reference,
        student: student._id,
        studentSnapshot: studentSnap(student),
        extraHoursRequest: request._id,
        term: termDoc._id,
        amount,
        status: spec.deferral.status,
        deferral: {
          installmentLabel: termDoc.installment.label,
          installmentDueDate: termDoc.installment.dueDate,
          confirmedAt: spec.deferral.at,
        },
        document: { number: `CONF-${spec.deferral.at.getUTCFullYear()}-${ref}`, issuedAt: spec.deferral.at },
        ...(voided ? { reversal: {
          kind: E.REVERSAL_TYPES.CANCEL_DEFERRED, reversedAt: spec.reversal.at,
          reversedBy: coordinatorSnap, reason: spec.reversal.reason,
        } } : {}),
        // The record's own status history (R101 detail page), alongside the request's settlement history.
        history: [
          { to: E.FINANCIAL_RECORD_STATUS.OUTSTANDING, by: studentSnap(student), at: spec.deferral.at },
          ...(voided ? [{ from: E.FINANCIAL_RECORD_STATUS.OUTSTANDING, to: E.FINANCIAL_RECORD_STATUS.VOIDED, by: coordinatorSnap, at: spec.reversal.at, note: spec.reversal.reason }] : []),
        ],
        createdAt: spec.deferral.at,
      });
      request.set({
        settlement: {
          option: E.SETTLEMENT_OPTIONS.DEFER,
          status: voided ? E.SETTLEMENT_STATUS.CANCELLED : E.SETTLEMENT_STATUS.DEFERRED,
          chosenAt: spec.deferral.at, settledAt: spec.deferral.at, activeRecord: record._id,
        },
        activatedAt: spec.deferral.at,
        ...(voided ? { revokedAt: spec.reversal.at } : {}),
        history: [
          { from: E.DECISION_STATUS.PENDING, to: E.DECISION_STATUS.APPROVED, by: coordinatorSnap, at: spec.approvedAt },
          { from: E.SETTLEMENT_STATUS.AWAITING_PAYMENT_CHOICE, to: E.SETTLEMENT_STATUS.DEFERRED, by: studentSnap(student), at: spec.deferral.at },
          ...(voided ? [{ from: E.SETTLEMENT_STATUS.DEFERRED, to: E.SETTLEMENT_STATUS.CANCELLED, by: coordinatorSnap, at: spec.reversal.at, note: spec.reversal.reason }] : []),
        ],
      });
      extraHoursRequests.push(request);
      financialRecords.push(record);
      return; // Deferred charges never move money through the wallet.
    }
    const status = spec.payment.status || E.FINANCIAL_RECORD_STATUS.REFUNDED;
    const refunded = status === E.FINANCIAL_RECORD_STATUS.REFUNDED;
    const paid = refunded || status === E.FINANCIAL_RECORD_STATUS.SUCCEEDED;
    const settlementStatus = {
      [E.FINANCIAL_RECORD_STATUS.SUCCEEDED]: E.SETTLEMENT_STATUS.PAID,
      [E.FINANCIAL_RECORD_STATUS.REFUNDED]: E.SETTLEMENT_STATUS.REFUNDED,
      [E.FINANCIAL_RECORD_STATUS.FAILED]: E.SETTLEMENT_STATUS.FAILED,
      [E.FINANCIAL_RECORD_STATUS.CANCELLED]: E.SETTLEMENT_STATUS.CANCELLED,
    }[status];
    const record = new FinancialRecord({
      kind: E.FINANCIAL_RECORD_KINDS.PAYMENT,
      reference: spec.payment.reference,
      student: student._id,
      studentSnapshot: studentSnap(student),
      extraHoursRequest: request._id,
      term: termDoc._id,
      amount,
      status,
      payment: {
        method: spec.payment.method,
        attempt: 1,
        ...(spec.payment.method === E.PAYMENT_METHODS.GATEWAY
          ? { gatewayProvider: 'stripe_test', gatewayTransactionId: spec.payment.gatewayTransactionId } : {}),
        ...(paid ? { paidAt: spec.payment.at } : {}),
        failureReason: spec.payment.failureReason,
      },
      ...(paid ? { document: { number: `RCPT-${spec.payment.at.getUTCFullYear()}-${ref}`, issuedAt: spec.payment.at } } : {}),
      ...(refunded ? { reversal: {
        kind: E.REVERSAL_TYPES.REFUND, reversedAt: spec.reversal.at, reversedBy: coordinatorSnap, reason: spec.reversal.reason,
      } } : {}),
      // The record's own status history (R101 detail page). A gateway attempt starts as initiated and
      // the gateway (system, no "by") settles it; a wallet payment succeeds at once.
      history: spec.payment.method === E.PAYMENT_METHODS.GATEWAY
        ? [
          { to: E.FINANCIAL_RECORD_STATUS.INITIATED, by: studentSnap(student), at: spec.payment.at },
          { from: E.FINANCIAL_RECORD_STATUS.INITIATED, to: paid ? E.FINANCIAL_RECORD_STATUS.SUCCEEDED : status, at: spec.payment.at, note: spec.payment.failureReason },
        ]
        : [{ to: E.FINANCIAL_RECORD_STATUS.SUCCEEDED, by: studentSnap(student), at: spec.payment.at }],
      createdAt: spec.payment.at,
    });
    request.set({
      settlement: {
        option: E.SETTLEMENT_OPTIONS.PAY_NOW,
        status: settlementStatus,
        chosenAt: spec.payment.at,
        ...(paid ? { settledAt: spec.payment.at } : {}),
        activeRecord: record._id,
      },
      ...(paid ? { activatedAt: spec.payment.at } : {}),
      ...(refunded ? { revokedAt: spec.reversal.at } : {}),
      history: [
        { from: E.DECISION_STATUS.PENDING, to: E.DECISION_STATUS.APPROVED, by: coordinatorSnap, at: spec.approvedAt },
        { from: E.SETTLEMENT_STATUS.AWAITING_PAYMENT_CHOICE, to: paid ? E.SETTLEMENT_STATUS.PAID : settlementStatus, by: studentSnap(student), at: spec.payment.at },
        ...(refunded ? [{ from: E.SETTLEMENT_STATUS.PAID, to: E.SETTLEMENT_STATUS.REFUNDED, by: coordinatorSnap, at: spec.reversal.at, note: spec.reversal.reason }] : []),
      ],
    });
    if (refunded) {
      record.history.push({ from: E.FINANCIAL_RECORD_STATUS.SUCCEEDED, to: E.FINANCIAL_RECORD_STATUS.REFUNDED, by: coordinatorSnap, at: spec.reversal.at, note: spec.reversal.reason });
    }
    extraHoursRequests.push(request);
    financialRecords.push(record);
    const event = { student, amount, record, request };
    if (paid && spec.payment.method === E.PAYMENT_METHODS.WALLET) {
      walletEvents.push({ ...event, at: spec.payment.at, type: E.WALLET_TX_TYPES.DEBIT, reason: E.WALLET_TX_REASONS.PAYMENT, reference: `WAL-2025-${ref}P` });
    }
    if (refunded) walletEvents.push({ ...event, at: spec.reversal.at, type: E.WALLET_TX_TYPES.CREDIT, reason: E.WALLET_TX_REASONS.REFUND, reference: `WAL-2025-${ref}R` });
  });

  // Each request is checked alone above, so also check them together (Req 83, 91): a student never has
  // two charges active at once in a term (each already uses the +3 allowance), and hours that stayed
  // active in a finished term must have reached the transcript.
  const activeWindows = new Map(); // student|term -> [{ code, from, to }]
  extraHoursRequests.forEach((request) => {
    if (!request.activatedAt) return;
    const code = request.courses[0].courseCode;
    const key = `${request.student}|${request.term}`;
    const window = { code, from: request.activatedAt, to: request.revokedAt || new Date(8.64e15) };
    const clash = (activeWindows.get(key) || []).find((w) => w.from < window.to && window.from < w.to);
    if (clash) walletProblems.push(`${request.studentSnapshot.studentId} ${code}: active at the same time as ${clash.code} in that term (Req 83)`);
    activeWindows.set(key, [...(activeWindows.get(key) || []), window]);

    const termDoc = testTerms.find((t) => String(t._id) === String(request.term));
    if (!request.revokedAt && termDoc.teachingEnd < now) {
      const semester = extraHoursSemester.get(request);
      const onTranscript = (attemptsByStudent.get(String(request.student)) || [])
        .some((a) => a.courseCode === code && a.semesterNumber === semester);
      if (!onTranscript) walletProblems.push(`${request.studentSnapshot.studentId} ${code}: paid or deferred hours stayed active, so semester ${semester} of the transcript needs the course`);
    }
  });

  // Each balanceAfter follows from the previous one; a wallet payment needs the full amount (no split payments).
  const balance = new Map(); // student _id -> running balance
  const walletTransactions = walletEvents.sort((a, b) => a.at - b.at).map((e) => {
    const key = String(e.student._id);
    const after = (balance.get(key) ?? 0) + (e.type === E.WALLET_TX_TYPES.CREDIT ? e.amount : -e.amount);
    if (after < 0) walletProblems.push(`${e.reference}: the wallet does not cover ${e.amount} (no split payments, Req 91)`);
    balance.set(key, after);
    const tx = new WalletTransaction({
      student: e.student._id,
      type: e.type,
      reason: e.reason,
      amount: e.amount,
      balanceAfter: after,
      financialRecord: e.record._id,
      extraHoursRequest: e.request._id,
      reference: e.reference,
      createdAt: e.at,
    });
    if (e.reason === E.WALLET_TX_REASONS.PAYMENT) e.record.payment.walletTransaction = tx._id;
    else e.record.reversal.walletTransaction = tx._id;
    return tx;
  });
  allStudents.forEach((s) => {
    const expected = balance.get(String(s._id)) ?? 0;
    if ((s.walletBalance ?? 0) !== expected) walletProblems.push(`${s.fullName}: walletBalance ${s.walletBalance} should be ${expected}, the last wallet balance`);
  });
  assertNone(walletProblems, 'extra-hours history and wallet');

  // Notifications: recipient is looked up by email among the seeded users.
  const notifications = data.notifications.map(({ to, hoursAgo: h, read, emailRequested, ...n }) => {
    const recipient = userByEmail.get(to);
    if (!recipient) throw new Error(`Notification "${n.title}": unknown recipient "${to}"`);
    const createdAt = hoursAgo(h);
    return new Notification({
      ...n,
      recipient: recipient._id,
      createdAt,
      readAt: read ? new Date(createdAt.getTime() + 30 * 60 * 1000) : null,
      email: emailRequested
        ? { requested: true, status: 'sent', sentAt: createdAt, attempts: 1 }
        : undefined,
    });
  });

  /* ---------------------------------------------------------------- */
  /* Course offerings + slots (Req 22-27): current term, plus history in the previous term */
  /* ---------------------------------------------------------------- */
  // Builds one term's offerings and slots, and checks them with the publish rules of
  // courseOfferingService.publishProblems (Req 22, 25, 27), run without a database. Drafts are
  // checked too, so the Administrator can publish them.
  const offeringProblems = [];
  const buildTermOfferings = (termDoc, plan) => {
    const timetable = data.buildTestTimetable(plan);
    const offeringByCode = new Map();
    const offerings = timetable.offerings.map(({ courseCode, instructors: emails, status, ...o }) => {
      const published = status === E.PUBLICATION_STATUS.PUBLISHED;
      const offering = new CourseOffering({
        ...o,
        term: termDoc._id,
        course: courseOf(courseCode)._id,
        courseCode,
        instructors: emails.map(instructorRef),
        status,
        ...(published ? { publishedAt: now, publishedBy: administrator._id } : {}),
        createdBy: administrator._id,
      });
      offeringByCode.set(courseCode, offering);
      return offering;
    });
    const sectionByKey = new Map(); // `${code}|${type}|${major}|${semester}|${groupNumber}` -> Section
    const sections = timetable.sections.map(({ courseCode, instructorEmail, ...s }) => {
      const section = new Section({
        ...s,
        offering: offeringByCode.get(courseCode)._id,
        term: termDoc._id,
        course: courseOf(courseCode)._id,
        instructor: instructorRef(instructorEmail),
      });
      sectionByKey.set(`${courseCode}|${s.type}|${s.major || ''}|${s.semester || ''}|${s.groupNumber}`, section);
      return section;
    });

    const slots = [];
    offerings.forEach((offering) => {
      const course = courseOf(offering.courseCode);
      const own = sections.filter((s) => String(s.offering) === String(offering._id));
      if (!course.offeringSeasons.includes(termDoc.season)) offeringProblems.push(`${course.code} is not offered in ${termDoc.season}`);
      const tutorialOnly = tutorialOnlyProblem(course);
      if (tutorialOnly) offeringProblems.push(tutorialOnly);
      const missing = missingComponents(course, own);
      if (missing.length) offeringProblems.push(`${course.code} is missing ${missing.join(', ')} slots`);
      own.forEach((s) => { const p = meetingCountProblem(course, s); if (p) offeringProblems.push(p); });
      offeringProblems.push(...instructorProblems(course.code, offering.instructors, own));
      own.forEach((s) => slots.push({
        id: s._id, label: sectionLabel(s, course.code), meetings: s.meetings, instructor: effectiveInstructor(s, offering.instructors),
      }));
    });
    findResourceConflicts(slots, []).forEach((c) => offeringProblems.push(`${termDoc.name || termDoc.academicYear}: ${c.message}`));
    // A cohort's slot by number: lecture N = Group N's lecture, tutorial / lab N = Tut N (Reqs 28-30).
    const sectionOf = (code, type, groupNumber, { major, semester }) => (groupNumber == null
      ? null : sectionByKey.get(`${code}|${type}|${major}|${semester}|${groupNumber}`) || null);
    return {
      offerings, sections, offeringByCode, sectionOf, studyGroups: timetable.studyGroups,
    };
  };

  const current = buildTermOfferings(term, undefined);
  const past = data.PAST_TERM_PLANS.map((plan) => {
    const pastTerm = testTerms.find((t) => t.academicYear === plan.academicYear && t.season === plan.season);
    if (!pastTerm) throw new Error(`Seed: past term plan ${plan.season} ${plan.academicYear} must name one of the testTerms`);
    return buildTermOfferings(pastTerm, plan);
  });
  assertNone(offeringProblems, 'course offerings');
  const { offeringByCode, sectionOf } = current;
  const isPublished = (code) => offeringByCode.get(code)?.status === E.PUBLICATION_STATUS.PUBLISHED;

  /* ---------------------------------------------------------------- */
  /* Published schedule templates (Req 28, 29)                         */
  /* ---------------------------------------------------------------- */
  const templateProblems = [];
  const sectionById = new Map(current.sections.map((s) => [String(s._id), s]));
  // Same course list as scheduleGroupService.getTemplateCourses: published, eligible, not elective.
  const templateCodes = (major, semester) => current.offerings
    .filter((o) => o.status === E.PUBLICATION_STATUS.PUBLISHED)
    .filter((o) => o.eligibleGroups.some((g) => g.semester === semester && [major, 'ALL'].includes(g.major)))
    .map((o) => courseOf(o.courseCode))
    .filter((c) => !c.isArchived && c.courseType !== E.COURSE_TYPES.ELECTIVE)
    .map((c) => c.code)
    .sort();
  // scheduleGroupService.buildEntries: one entry per course per tutorial, with the group's lecture
  // and that course's Tut N / Lab N, only for the components the course has.
  const owner = new Map(); // section id -> template name (every tagged slot belongs to one group)
  const scheduleGroups = current.studyGroups.filter((g) => g.isTemplate).map(({
    major, semester, groupNumber, tutorialNumbers,
  }) => {
    const name = cohortName(major, semester, groupNumber);
    const cohort = { major, semester };
    const codes = templateCodes(major, semester);
    // scheduleGroupService.catalogueGaps: a published template covers every catalogue course of its
    // major + semester offered this season (non-elective, not archived).
    courses.filter((c) => !c.isArchived && c.courseType !== E.COURSE_TYPES.ELECTIVE && c.offeringSeasons.includes(term.season)
      && c.placements.some((p) => p.semester === semester && [major, 'ALL'].includes(p.major)))
      .filter((c) => !codes.includes(c.code))
      .forEach((c) => templateProblems.push(`${name}: ${c.code} is a ${major} ${semester} course in the catalogue but is not offered to ${major} ${semester} this term`));
    const entries = tutorialNumbers.flatMap((n) => codes.map((code) => {
      const course = courseOf(code);
      const required = course.requiredComponents;
      const chosen = {
        lecture: required.includes('lecture') ? sectionOf(code, 'lecture', groupNumber, cohort) : null,
        tutorial: required.includes('tutorial') ? sectionOf(code, 'tutorial', n, cohort) : null,
        lab: required.includes('lab') ? sectionOf(code, 'lab', n, cohort) : null,
      };
      required.forEach((t) => { if (!chosen[t]) templateProblems.push(`${name} tutorial ${n}: ${code} has no ${t}`); });
      COMPONENTS.forEach((t) => {
        const s = chosen[t];
        if (!s) return;
        if (s.studyGroup !== groupNumber) templateProblems.push(`${name}: ${sectionLabel(s, code)} is tagged for group ${s.studyGroup}`);
        const id = String(s._id);
        if (owner.has(id) && owner.get(id) !== name) templateProblems.push(`${name}: ${sectionLabel(s, code)} already belongs to ${owner.get(id)}`);
        owner.set(id, name);
      });
      return {
        course: course._id,
        courseCode: course.code,
        offering: offeringByCode.get(code)._id,
        tutorialNumber: n,
        sections: Object.fromEntries(COMPONENTS.map((t) => [t, chosen[t]?._id || null])),
      };
    }));
    // Each tutorial is one student's week: no clashes inside it.
    tutorialNumbers.forEach((n) => {
      const blocks = entries.filter((e) => e.tutorialNumber === n).flatMap((e) => COMPONENTS.filter((t) => e.sections[t]).map((t) => {
        const sec = sectionById.get(String(e.sections[t]));
        return { label: sectionLabel(sec, e.courseCode), meetings: sec.meetings };
      }));
      findClashes(blocks).forEach(({ first, second }) => templateProblems.push(`${name} tutorial ${n}: ${first.label} clashes with ${second.label}`));
    });
    return new ScheduleGroup({
      term: term._id,
      major,
      semester,
      groupNumber,
      label: templateLabel(major, semester, groupNumber),
      entries,
      courseSignature: buildCourseSignature(entries.map((e) => e.courseCode)),
      tutorialNumbers,
      status: E.PUBLICATION_STATUS.PUBLISHED,
      publishedAt: now,
      studentsChangedAt: now,
      createdBy: coordinator._id,
    });
  });
  assertNone(templateProblems, 'schedule templates');
  const groupById = new Map(scheduleGroups.map((g) => [String(g._id), g]));
  // The template that has tutorial N of a cohort (tutorial numbers run on across a cohort's groups).
  const groupWithTutorial = (major, semester, n) => scheduleGroups
    .find((g) => g.major === major && g.semester === semester && g.tutorialNumbers.includes(n));

  /* ---------------------------------------------------------------- */
  /* Normal students' processed schedules (Req 30-34, 49)              */
  /* ---------------------------------------------------------------- */
  const scheduleProblems = [];
  const schedules = [];
  const activities = [];
  const coordinatorSnapshot = personSnapshot(coordinator);
  const workflowFor = (status, blockingStep, updatedAt, pendingRequestTypes = []) => ({
    term: term._id, status, blockingStep, pendingRequestTypes, updatedAt,
  });
  const ASSIGNED_HOURS_AGO = 100;
  const standardScheduleOf = new Map(); // studentId -> Schedule
  // scheduleGroupService.toScheduleItems
  const templateItems = (group, n) => group.entries.filter((e) => e.tutorialNumber === n).map((e) => ({
    course: e.course,
    courseCode: e.courseCode,
    creditHours: courseOf(e.courseCode).creditHours,
    offering: e.offering,
    sections: e.sections,
    source: E.SCHEDULE_ITEM_SOURCES.TEMPLATE,
    addedBy: coordinator._id,
  }));

  Object.entries(data.groupAssignments || {}).forEach(([studentId, tutorialNumber]) => {
    const student = studentOf(studentId);
    const group = groupWithTutorial(student.major, student.currentSemester, tutorialNumber);
    // Same checks as scheduleAssignmentService.checkStudents (Req 30).
    if (student.studentType !== E.STUDENT_TYPES.NORMAL) scheduleProblems.push(`${studentId}: only normal students join schedule groups`);
    if (student.accountStatus !== E.ACCOUNT_STATUS.ACTIVE) scheduleProblems.push(`${studentId}: account is deactivated`);
    if (student.enrollmentStatus !== E.ENROLLMENT_STATUS.ACTIVE) scheduleProblems.push(`${studentId}: is not currently enrolled`);
    if (!group) {
      scheduleProblems.push(`${studentId}: no ${cohortName(student.major, student.currentSemester)} template has tutorial ${tutorialNumber}`);
      return;
    }
    const at = hoursAgo(ASSIGNED_HOURS_AGO);
    const schedule = new Schedule({
      student: student._id,
      studentId,
      term: term._id,
      kind: E.SCHEDULE_KINDS.STANDARD,
      standardGroup: group._id,
      standardTutorial: tutorialNumber,
      items: templateItems(group, tutorialNumber),
      state: E.SCHEDULE_STATES.PROCESSED,
      createdBy: coordinatorSnapshot,
      processedAt: at,
      processedBy: coordinatorSnapshot,
    });
    schedules.push(schedule);
    standardScheduleOf.set(studentId, schedule);
    activities.push(new ScheduleActivity({
      student: student._id,
      studentId,
      studentName: student.fullName,
      schedule: schedule._id,
      term: term._id,
      scheduleRevision: schedule.revision,
      action: E.SCHEDULE_ACTIVITY_ACTIONS.GROUP_ASSIGNED,
      actor: coordinatorSnapshot,
      details: {
        fromGroup: null,
        toGroup: { id: String(group._id), name: placementName(group.major, group.semester, group.groupNumber, tutorialNumber), tutorialNumber },
      },
      at,
    }));
    student.workflow = workflowFor(E.WORKFLOW_STATUS.SCHEDULE_ASSIGNED, null, at);
  });

  /* ---------------------------------------------------------------- */
  /* Whole-schedule swap requests (Req 34-39), applied oldest first    */
  /* ---------------------------------------------------------------- */
  const swapProblems = [];
  const swapHoursAgo = hoursBefore(term.swapDeadline);
  // Open requests expire when swaps close: the deadline, or the term end with DEV_DEADLINES_OPEN=swap (as
  // swapRequestService stores it), so a database seeded with swaps kept open still has open requests.
  const swapClosesAt = effectiveDeadline(term, E.TERM_DEADLINES.SWAP);
  const swaps = [...(data.swapRequests || [])].sort((a, b) => b.hoursAgo - a.hoursAgo).map((spec) => {
    const requester = studentOf(spec.requester);
    const fail = (message) => swapProblems.push(`swap by ${spec.requester}: ${message}`);
    const schedule = standardScheduleOf.get(spec.requester);
    if (!schedule) { fail('the requester needs a processed standard schedule (Req 35)'); return null; }
    // Swaps are between tutorials of the requester's cohort, in any group (Req 34).
    const cohortGroup = (n) => groupWithTutorial(requester.major, requester.currentSemester, n);
    const fromGroup = cohortGroup(spec.fromTutorial);
    const desired = spec.desiredTutorials.map(cohortGroup);
    if (schedule.standardTutorial !== spec.fromTutorial) fail(`the requester is not in tutorial ${spec.fromTutorial}`);
    if (desired.some((g) => !g) || spec.desiredTutorials.includes(spec.fromTutorial)) fail('desired tutorials must be other tutorials of the same cohort (Req 34)');
    const signature = buildCourseSignature(schedule.items.map((i) => i.courseCode));
    if (desired.some((g) => g && g.courseSignature !== signature)) fail('desired groups must have exactly the same courses (Req 34)');
    const windowProblem = outsideWindow(swapHoursAgo(spec.hoursAgo), term, term.swapDeadline, 'the request');
    if (windowProblem) fail(windowProblem);
    // Completing or withdrawing comes after the request (and, being before the deadline, inside the window).
    if ([spec.completedHoursAgo, spec.withdrawnHoursAgo].some((h) => h != null && h > spec.hoursAgo)) {
      fail('a request is completed or withdrawn after it was made');
    }

    const request = new SwapRequest({
      term: term._id,
      requester: requester._id,
      requesterStudentId: requester.studentId,
      requesterSchedule: schedule._id,
      currentGroup: fromGroup?._id,
      currentTutorial: spec.fromTutorial,
      desiredGroups: desired.filter(Boolean).map((g) => g._id),
      desiredTutorials: spec.desiredTutorials,
      courseSignature: signature,
      status: spec.status === E.SWAP_STATUS.OPEN && now > swapClosesAt ? E.SWAP_STATUS.EXPIRED : spec.status,
      expiresAt: swapClosesAt,
      createdAt: swapHoursAgo(spec.hoursAgo),
    });
    if (request.status === E.SWAP_STATUS.EXPIRED) request.expiredAt = swapClosesAt;
    if (spec.status === E.SWAP_STATUS.WITHDRAWN) request.withdrawnAt = swapHoursAgo(spec.withdrawnHoursAgo);
    if (spec.status === E.SWAP_STATUS.COMPLETED) {
      // Req 37: the completer's tutorial must be one of the desired tutorials; then both students
      // exchange their group, tutorial and every slot (seat counts do not change).
      const completer = studentOf(spec.completedBy);
      const other = standardScheduleOf.get(spec.completedBy);
      if (!other || !spec.desiredTutorials.includes(other.standardTutorial)
        || completer.major !== requester.major || completer.currentSemester !== requester.currentSemester) {
        fail(`${spec.completedBy} must be in one of the desired tutorials of the same cohort`);
      } else {
        Object.assign(request, {
          completedBy: completer._id,
          completedAt: swapHoursAgo(spec.completedHoursAgo),
          completedBySchedule: other._id,
          completedWithGroup: other.standardGroup,
          completedWithTutorial: other.standardTutorial,
        });
        const [groupA, tutorialA, itemsA] = [schedule.standardGroup, schedule.standardTutorial, schedule.items.map((i) => i.toObject())];
        schedule.set({ standardGroup: other.standardGroup, standardTutorial: other.standardTutorial, items: other.items.map((i) => i.toObject()) });
        other.set({ standardGroup: groupA, standardTutorial: tutorialA, items: itemsA });
      }
    }
    return request;
  }).filter(Boolean);
  assertNone(swapProblems, 'swap requests');

  // Normal-student workflow (Req 6): from their latest swap action, else Schedule Assigned.
  standardScheduleOf.forEach((schedule, studentId) => {
    const student = studentOf(studentId);
    const mine = swaps.filter((s) => String(s.requester) === String(student._id) || String(s.completedBy) === String(student._id));
    const open = mine.find((s) => s.status === E.SWAP_STATUS.OPEN && String(s.requester) === String(student._id));
    const actionAt = (s) => s.completedAt || s.withdrawnAt || s.expiredAt || s.createdAt;
    const latest = mine.sort((a, b) => actionAt(b) - actionAt(a))[0];
    if (open) {
      student.workflow = workflowFor(E.WORKFLOW_STATUS.SWAP_REQUEST_OPEN, E.BLOCKING_STEPS.SWAP_PARTNER, open.createdAt, [E.PENDING_REQUEST_TYPES.SWAP]);
    } else if (latest?.status === E.SWAP_STATUS.COMPLETED) {
      student.workflow = workflowFor(E.WORKFLOW_STATUS.SWAP_COMPLETED, null, latest.completedAt);
    } else if (latest?.status === E.SWAP_STATUS.WITHDRAWN) {
      student.workflow = workflowFor(E.WORKFLOW_STATUS.SWAP_WITHDRAWN, null, latest.withdrawnAt);
    } else if (latest?.status === E.SWAP_STATUS.EXPIRED) {
      student.workflow = workflowFor(E.WORKFLOW_STATUS.SWAP_EXPIRED, null, latest.expiredAt);
    }
  });

  /* ---------------------------------------------------------------- */
  /* Advising schedules built by the assigned advisor (Req 31-33, 79)  */
  /* ---------------------------------------------------------------- */
  // Hours ago of each action; they match the notifications in data.js.
  const ADVISING_TIMES = {
    draft: { created: 2 },
    ready_for_review: { created: 30, ready: 12 },
    processed: { created: 40, ready: 24, processed: 10 },
    reopened: { created: 60, ready: 50, processed: 45, reopened: 20 },
  };
  const advisingScheduleOf = new Map(); // studentId -> Schedule
  const incompleteSchedules = new Set(); // drafts allowed to fail validation (data.js `incomplete`)
  (data.advisingSchedules || []).forEach(({
    studentId, state, studyGroup, sectionsFrom = {}, courses: codes, reopenReason, slotsPending = [], incomplete = false,
  }) => {
    const student = studentOf(studentId);
    const advisor = advisors.find((a) => String(a._id) === String(student.assignedAdvisor));
    const fail = (message) => scheduleProblems.push(`${studentId} ${student.fullName}: ${message}`);
    if (student.studentType !== E.STUDENT_TYPES.ADVISING) return fail('only advising students get advising schedules');
    if (!advisor) return fail('needs an assigned advisor to build the schedule');
    const times = ADVISING_TIMES[state];
    if (!times) return fail(`schedule state must be one of ${Object.keys(ADVISING_TIMES).join(', ')}`);
    if (state === 'reopened' && !reopenReason) return fail('a reopened schedule needs a reason (Req 82)');
    // Req 80: only a complete draft can be made Ready for Student Review (checked once validation runs, below).
    if ((incomplete || slotsPending.length) && state !== 'draft') return fail('only a draft can be incomplete (Req 80)');
    if (slotsPending.length && !incomplete) return fail('a course without its slots makes the draft incomplete: set incomplete');
    // The group's lecture and the tutorial's Tut N / Lab N of that course (only the components it has).
    const picksFor = (course) => {
      const g = sectionsFrom[course.code] || studyGroup;
      const cohort = { major: g.major, semester: g.semester };
      const number = { lecture: g.group, tutorial: g.tutorial, lab: g.tutorial };
      const picks = Object.fromEntries(course.requiredComponents.map((t) => [t, sectionOf(course.code, t, number[t], cohort)]));
      return course.requiredComponents.every((t) => picks[t]) ? picks : null;
    };

    const history = attemptsByStudent.get(String(student._id)) || [];
    const passed = new Set(history.filter((a) => a.result === E.ATTEMPT_RESULTS.PASSED).map((a) => a.courseCode.toUpperCase()));
    const taken = new Set(history.map((a) => a.courseCode.toUpperCase()));
    const mandatory = mandatoryCodes(student);
    const items = codes.map((code) => {
      const course = courseOf(code);
      // slotsPending: added to the draft, slots not chosen yet (Req 75-78).
      const picks = slotsPending.includes(code) ? {} : picksFor(course);
      if (!isPublished(course.code) || !picks) {
        fail(`${code} has no published offering in the chosen study group (Req 27)`);
        return null;
      }
      if (passed.has(course.code.toUpperCase())) fail(`${code} is already passed`);
      courses.filter((c) => course.prerequisites.some((p) => String(p) === String(c._id)))
        .filter((pre) => !passed.has(pre.code.toUpperCase()))
        .forEach((pre) => fail(`${code} needs ${pre.code} first (Req 79)`));
      const isMandatory = mandatory.includes(course.code.toUpperCase());
      return {
        course: course._id,
        courseCode: course.code,
        creditHours: course.creditHours,
        offering: offeringByCode.get(course.code)._id,
        sections: Object.fromEntries(COMPONENTS.map((t) => [t, picks[t]?._id || null])),
        source: isMandatory ? E.SCHEDULE_ITEM_SOURCES.MANDATORY : E.SCHEDULE_ITEM_SOURCES.ELIGIBLE,
        isMandatory,
        isRepeated: taken.has(course.code.toUpperCase()),
        addedBy: advisor._id,
        addedAt: hoursAgo(times.created),
      };
    }).filter(Boolean);
    // Req 63, 79: mandatory courses offered this term must be in the schedule, unless their removal was approved (Req 69).
    const removed = (data.mandatoryRemovalRequests || [])
      .filter((r) => r.studentId === studentId && r.decision?.status === E.DECISION_STATUS.APPROVED)
      .map((r) => courseOf(r.courseCode).code.toUpperCase());
    mandatory.filter((code) => !removed.includes(code))
      .filter((code) => isPublished(courseOf(code).code) && !items.some((i) => i.courseCode.toUpperCase() === code))
      .forEach((code) => fail(`mandatory course ${code} is offered this term but missing`));
    const allowance = creditAllowance(student);
    const hours = items.reduce((sum, i) => sum + i.creditHours, 0);
    if (allowance == null) fail(`no credit-hour allowance is defined for semester ${student.currentSemester}`);
    else if (hours > allowance) fail(`${hours} credit hours is over the ${allowance}-hour allowance (Req 59)`);

    const advisorSnapshot = personSnapshot(advisor);
    const at = (step) => (times[step] == null ? undefined : hoursAgo(times[step]));
    const reopened = state === 'reopened';
    const schedule = new Schedule({
      student: student._id,
      studentId,
      term: term._id,
      kind: E.SCHEDULE_KINDS.ADVISING,
      items,
      // Reopen (Req 82) puts the schedule back to a draft and starts a new version.
      state: reopened ? E.SCHEDULE_STATES.DRAFT : state,
      revision: reopened ? 2 : 1,
      credit: { standardAllowance: allowance, approvedExtraHours: 0 },
      // Filled in with scheduleValidationService's own rules once seats are counted (below).
      validation: { checkedAt: at('ready') || at('created'), isComplete: true, issues: [] },
      createdBy: advisorSnapshot,
      ...(times.ready ? { readyForReviewAt: at('ready'), readyForReviewBy: advisorSnapshot } : {}),
      ...(times.processed ? { processedAt: at('processed'), processedBy: advisorSnapshot } : {}),
      ...(reopened ? { lastReopenedAt: at('reopened'), lastReopenedBy: coordinatorSnapshot, lastReopenReason: reopenReason } : {}),
    });
    schedules.push(schedule);
    advisingScheduleOf.set(studentId, schedule);
    if (incomplete) incompleteSchedules.add(schedule);
    const activity = (action, step, actor = advisorSnapshot, revision = 1, extra = {}) => new ScheduleActivity({
      student: student._id,
      studentId,
      studentName: student.fullName,
      schedule: schedule._id,
      term: term._id,
      scheduleRevision: revision,
      action,
      actor,
      at: at(step),
      ...extra,
    });
    activities.push(activity(E.SCHEDULE_ACTIVITY_ACTIONS.CREATED, 'created'));
    if (times.ready) activities.push(activity(E.SCHEDULE_ACTIVITY_ACTIONS.READY_FOR_REVIEW, 'ready'));
    if (times.processed) activities.push(activity(E.SCHEDULE_ACTIVITY_ACTIONS.PROCESSED, 'processed'));
    if (reopened) {
      activities.push(activity(E.SCHEDULE_ACTIVITY_ACTIONS.REOPENED, 'reopened', coordinatorSnapshot, 2, { reason: reopenReason }));
    }
    // Workflow status is derived from these actions (Req 6, 122), never typed in.
    // A pending slot-change request (below) moves Ready for Student Review to Change Request Pending.
    const WORKFLOW = {
      draft: [E.WORKFLOW_STATUS.DRAFT, E.BLOCKING_STEPS.BUILD_DRAFT, 'created'],
      ready_for_review: [E.WORKFLOW_STATUS.READY_FOR_STUDENT_REVIEW, E.BLOCKING_STEPS.STUDENT_REVIEW, 'ready'],
      processed: [E.WORKFLOW_STATUS.PROCESSED, null, 'processed'],
      reopened: [E.WORKFLOW_STATUS.REOPENED, E.BLOCKING_STEPS.BUILD_DRAFT, 'reopened'],
    };
    const [status, blockingStep, step] = WORKFLOW[state];
    student.workflow = workflowFor(status, blockingStep, at(step));
    return null;
  });

  /* ---------------------------------------------------------------- */
  /* Slot-change requests (Req 40-48)                                  */
  /* ---------------------------------------------------------------- */
  const slotChangeProblems = [];
  const slotChangeHoursAgo = hoursBefore(term.advisingDeadline);
  const slotChanges = (data.slotChangeRequests || []).map(({
    studentId, courseCode, componentType, preferenceNote, hoursAgo: h, withdrawnHoursAgo, decision,
  }) => {
    const student = studentOf(studentId);
    // withdrawnHoursAgo (optional): the student withdrew it, as slotChangeRequestService.withdrawalUpdate records.
    const withdrawn = withdrawnHoursAgo != null;
    if (withdrawn && withdrawnHoursAgo >= h) slotChangeProblems.push(`${studentId}: a request is withdrawn after it is submitted`);
    if (decision && (withdrawn || ![E.SLOT_CHANGE_STATUS.APPROVED, E.SLOT_CHANGE_STATUS.REJECTED].includes(decision.status)
      || !(decision.hoursAgo < h) || !decision.note)) {
      slotChangeProblems.push(`${studentId}: a decision is approved or rejected, with a note, after the request`);
    }
    const schedule = advisingScheduleOf.get(studentId);
    const item = schedule?.items.find((i) => i.courseCode === courseOf(courseCode).code);
    // Same checks as slotChangeRequestService.createSlotChangeRequest (Req 40).
    if (schedule?.state !== E.SCHEDULE_STATES.READY_FOR_REVIEW) slotChangeProblems.push(`${studentId}: requests need a schedule that is Ready for Student Review`);
    const windowProblem = outsideWindow(slotChangeHoursAgo(h), term, term.advisingDeadline, 'the request');
    if (windowProblem) slotChangeProblems.push(`${studentId}: ${windowProblem}`);
    if (!item?.sections?.[componentType]) slotChangeProblems.push(`${studentId}: ${courseCode} has no ${componentType} in the schedule`);
    // Only a pending request makes the student Change Request Pending (Req 6); a withdrawn or decided one leaves the status as is.
    if (!withdrawn && !decision) {
      student.workflow = workflowFor(
        E.WORKFLOW_STATUS.CHANGE_REQUEST_PENDING,
        E.BLOCKING_STEPS.SLOT_CHANGE_DECISION,
        slotChangeHoursAgo(h),
        [E.PENDING_REQUEST_TYPES.SLOT_CHANGE],
      );
    }
    const by = { ...personSnapshot(student), role: E.ROLES.STUDENT };
    const withdrawnAt = withdrawn ? slotChangeHoursAgo(withdrawnHoursAgo) : null;
    const currentSection = item?.sections?.[componentType];

    // Req 48, as slotChangeDecisionService records it: decided by the student's Advisor. Approval moves the
    // item to the replacement slot of the same course and type (seats and clashes are checked with the
    // other schedules below) and logs a slot_change_applied activity; the student is notified either way.
    let decided = {};
    if (decision && item && currentSection) {
      const reviewer = personSnapshot(advisors.find((a) => String(a._id) === String(student.assignedAdvisor)));
      const reviewedAt = slotChangeHoursAgo(decision.hoursAgo);
      const approved = decision.status === E.SLOT_CHANGE_STATUS.APPROVED;
      const from = sectionById.get(String(currentSection));
      const to = approved ? sectionOf(item.courseCode, componentType, decision.toNumber, { major: from.major, semester: from.semester }) : null;
      if (approved && (!to || String(to._id) === String(currentSection))) {
        slotChangeProblems.push(`${studentId}: ${courseCode} needs another ${componentType} numbered ${decision.toNumber}`);
      }
      decided = {
        status: decision.status,
        approvedSection: to?._id ?? null,
        reviewedBy: reviewer,
        reviewedAt,
        responseNote: decision.note,
        history: [
          { to: E.SLOT_CHANGE_STATUS.PENDING, by, at: slotChangeHoursAgo(h) },
          { from: E.SLOT_CHANGE_STATUS.PENDING, to: decision.status, by: reviewer, at: reviewedAt, note: decision.note },
        ],
        updatedAt: reviewedAt,
      };
      if (to) {
        item.sections[componentType] = to._id;
        activities.push(new ScheduleActivity({
          student: student._id,
          studentId,
          studentName: student.fullName,
          schedule: schedule._id,
          term: term._id,
          scheduleRevision: schedule.revision,
          action: E.SCHEDULE_ACTIVITY_ACTIONS.SLOT_CHANGE_APPLIED,
          actor: reviewer,
          details: {
            courseCode: item.courseCode,
            componentType,
            fromSection: from._id,
            from: sectionLabel(from, item.courseCode),
            toSection: to._id,
            to: sectionLabel(to, item.courseCode),
          },
          at: reviewedAt,
        }));
      }
      notifications.push(new Notification({
        recipient: student._id,
        type: E.NOTIFICATION_TYPES.SLOT_CHANGE_DECIDED,
        title: `Slot change ${approved ? 'approved' : 'rejected'}: ${item.courseCode}`,
        message: `${approved
          ? `Your ${componentType} change for ${item.courseCode} was approved. Your new slot is ${sectionLabel(to || from, item.courseCode)}.`
          : `Your ${componentType} change request for ${item.courseCode} was rejected.`} Note: ${decision.note}`,
        entity: { kind: 'SlotChangeRequest' },
        createdAt: reviewedAt,
      }));
    }
    const request = new SlotChangeRequest({
      term: term._id,
      schedule: schedule?._id,
      scheduleItem: item?._id,
      student: student._id,
      studentSnapshot: { ...personSnapshot(student), role: E.ROLES.STUDENT },
      advisor: student.assignedAdvisor,
      course: item?.course,
      courseCode: item?.courseCode,
      componentType,
      currentSection, // the slot when the student asked (an approval has already moved the item)
      preferenceNote,
      status: withdrawn ? E.SLOT_CHANGE_STATUS.WITHDRAWN : E.SLOT_CHANGE_STATUS.PENDING,
      ...(withdrawn ? {
        withdrawnAt,
        history: [
          { to: E.SLOT_CHANGE_STATUS.PENDING, by, at: slotChangeHoursAgo(h) },
          { from: E.SLOT_CHANGE_STATUS.PENDING, to: E.SLOT_CHANGE_STATUS.WITHDRAWN, by, at: withdrawnAt },
        ],
      } : {}),
      createdAt: slotChangeHoursAgo(h),
      updatedAt: withdrawnAt || slotChangeHoursAgo(h),
      ...decided,
    });
    if (decision) {
      activities.filter((a) => a.action === E.SCHEDULE_ACTIVITY_ACTIONS.SLOT_CHANGE_APPLIED && !a.details.slotChangeRequest
        && String(a.schedule) === String(schedule._id)).forEach((a) => { a.details = { ...a.details, slotChangeRequest: request._id }; });
      const notice = notifications.at(-1);
      notice.entity = { kind: 'SlotChangeRequest', id: request._id };
    }
    return request;
  });
  assertNone(slotChangeProblems, 'slot-change requests');

  /* ---------------------------------------------------------------- */
  /* Mandatory-course removal requests (Req 64-69)                     */
  /* ---------------------------------------------------------------- */
  const removalProblems = [];
  const removalHoursAgo = hoursBefore(term.advisingDeadline);
  const removalRequests = (data.mandatoryRemovalRequests || []).map(({
    studentId, courseCode, reason, details, hoursAgo: h, decision,
  }) => {
    const student = studentOf(studentId);
    const course = courseOf(courseCode);
    const advisor = advisors.find((a) => String(a._id) === String(student.assignedAdvisor));
    const fail = (message) => removalProblems.push(`${studentId} ${courseCode}: ${message}`);
    const createdAt = removalHoursAgo(h);
    // Same checks as mandatoryRemovalService.createRemovalRequest (Req 64).
    if (student.studentType !== E.STUDENT_TYPES.ADVISING) fail('only advising students have mandatory courses');
    if (student.enrollmentStatus === E.ENROLLMENT_STATUS.INACTIVE) fail('the student is not actively enrolled');
    if (!advisor) fail('needs an assigned Advisor in the advising system to make the request');
    const windowProblem = outsideWindow(createdAt, term, term.advisingDeadline, 'the request');
    if (windowProblem) fail(windowProblem);
    const schedule = advisingScheduleOf.get(studentId);
    if (schedule?.state === E.SCHEDULE_STATES.PROCESSED) fail('requests are refused on a processed schedule');
    // Approval removes the course from unprocessed schedules (Req 69), so a seeded approval cannot leave it there.
    if (decision?.status === E.DECISION_STATUS.APPROVED && schedule?.items.some((i) => i.courseCode === course.code)) {
      fail('an approved removal cannot still be in the schedule');
    }
    const attemptsOf = attemptsByStudent.get(String(student._id)) || [];
    const candidate = mandatoryCandidates(attemptsOf).find((c) => String(c.courseId) === String(course._id));
    if (!candidate) fail('is not a mandatory course (latest attempt must be failed or unattended)');
    else {
      removalReasonProblems({
        reason, candidate, attempts: attemptsOf, student, course,
        deferralThreshold: setting('graduation.deferralCompletedHoursThreshold'),
      }).forEach(fail);
    }
    if (decision && (!decision.note || decision.hoursAgo >= h)) fail('a decision needs a note and must come after the request');

    const by = personSnapshot(advisor);
    const decidedAt = decision && removalHoursAgo(decision.hoursAgo);
    const request = new MandatoryCourseRemovalRequest({
      term: term._id,
      student: student._id,
      studentSnapshot: { ...personSnapshot(student), role: E.ROLES.STUDENT },
      course: course._id,
      courseCode: course.code,
      courseName: course.name,
      creditHours: course.creditHours,
      mandatoryBecause: candidate ? { result: candidate.result, ...candidate.latestAttempt } : undefined,
      reason,
      details,
      requestedBy: by,
      decision: decision
        ? { status: decision.status, decidedBy: coordinatorSnapshot, decidedAt, note: decision.note }
        : { status: E.DECISION_STATUS.PENDING },
      history: [
        { to: E.DECISION_STATUS.PENDING, by, at: createdAt, note: 'Request submitted' },
        ...(decision ? [{
          from: E.DECISION_STATUS.PENDING, to: decision.status, by: coordinatorSnapshot, at: decidedAt, note: decision.note,
        }] : []),
      ],
      createdAt,
      updatedAt: decidedAt || createdAt,
    });
    // The notifications the API sends: Coordinator on submission, Advisor on the decision.
    notifications.push(new Notification({
      recipient: coordinator._id,
      type: E.NOTIFICATION_TYPES.MANDATORY_REMOVAL_REQUESTED,
      title: 'Mandatory-course removal requested',
      message: `${advisor?.fullName} asked to remove ${course.code} from the mandatory courses of ${student.fullName} (${studentId}).`,
      entity: { kind: 'MandatoryCourseRemovalRequest', id: request._id },
      link: `/coordinator/mandatory-removal-requests/${request._id}`,
      createdAt,
      readAt: decision ? decidedAt : null,
    }));
    if (decision) {
      const approved = decision.status === E.DECISION_STATUS.APPROVED;
      notifications.push(new Notification({
        recipient: advisor?._id,
        type: E.NOTIFICATION_TYPES.MANDATORY_REMOVAL_DECIDED,
        title: `Mandatory-course removal ${approved ? 'approved' : 'rejected'}`,
        message: `${coordinator.fullName} ${approved ? 'approved' : 'rejected'} removing ${course.code} from the mandatory courses of `
          + `${student.fullName} (${studentId})${approved ? '' : '; it stays mandatory'}. Note: ${decision.note}`,
        entity: { kind: 'MandatoryCourseRemovalRequest', id: request._id },
        link: `/students/${student._id}/profile`,
        createdAt: decidedAt,
      }));
    } else {
      // Req 6: a removal awaiting the Coordinator makes the student Pending Approval (deriveWorkflow), with
      // or without an unprocessed schedule. The status dates from the later of the request and the schedule.
      const since = schedule && student.workflow?.updatedAt > createdAt ? student.workflow.updatedAt : createdAt;
      student.workflow = workflowFor(
        E.WORKFLOW_STATUS.PENDING_APPROVAL,
        E.BLOCKING_STEPS.MANDATORY_REMOVAL_DECISION,
        since,
        [E.PENDING_REQUEST_TYPES.MANDATORY_REMOVAL],
      );
    }
    return request;
  });
  assertNone(removalProblems, 'mandatory-course removal requests');

  /* ---------------------------------------------------------------- */
  /* Current-term approved extra-hours requests (Req 87-93, 117)       */
  /* ---------------------------------------------------------------- */
  // Approved and not settled yet, so the student can choose, pay, defer or retry (Req 90-93).
  // Same Req 83 checks as extraHoursService on the student's current advising schedule.
  const settlementProblems = [];
  (data.currentExtraHoursRequests || []).forEach((spec) => {
    const student = studentOf(spec.studentId);
    const course = courseOf(spec.course);
    const schedule = advisingScheduleOf.get(spec.studentId);
    const advisor = advisors.find((a) => String(a._id) === String(student.assignedAdvisor));
    const fail = (message) => settlementProblems.push(`${spec.studentId} ${spec.course}: ${message}`);
    if (!schedule || schedule.state === E.SCHEDULE_STATES.PROCESSED) { fail('needs an unprocessed advising schedule this term (Req 83)'); return; }
    if (!advisor) { fail('needs an assigned Advisor in the advising system (Req 83)'); return; }
    if (student.academicStanding === E.ACADEMIC_STANDING.PROBATION) fail('probation students can never get extra hours (Req 83)');
    const offering = offeringByCode.get(course.code);
    if (!isPublished(course.code) || !offering.eligibleGroups.some((g) => g.semester === student.currentSemester && [student.major, 'ALL'].includes(g.major))) {
      fail(`needs a published offering for ${student.major} ${student.currentSemester} (Req 83)`);
    }
    const history = attemptsByStudent.get(String(student._id)) || [];
    const passedCodes = new Set(history.filter((a) => a.result === E.ATTEMPT_RESULTS.PASSED).map((a) => a.courseCode.toUpperCase()));
    if (passedCodes.has(course.code.toUpperCase())) fail('course was already passed');
    courses.filter((c) => course.prerequisites.some((p) => String(p) === String(c._id)))
      .filter((pre) => !passedCodes.has(pre.code.toUpperCase()))
      .forEach((pre) => fail(`needs ${pre.code} first`));
    if (schedule.items.some((i) => i.courseCode === course.code)) fail('course is already in the schedule');
    const standardAllowance = creditAllowance(student);
    const scheduledHours = schedule.items.reduce((sum, i) => sum + i.creditHours, 0);
    const resultingTotalHours = scheduledHours + course.creditHours;
    const graduatingWithinOneYear = student.graduatingWithinOneYear || data.graduationPlans.some((plan) =>
      plan.studentId === spec.studentId && plan.status === E.GRADUATION_PLAN_STATUS.ACCEPTED
      && plan.decidedHoursAgo >= (spec.approvedHoursAgo ?? spec.requestedHoursAgo));
    const maxTotalHours = Math.min(34, setting('creditHours.maxTotal'),
      graduatingWithinOneYear ? 34 : standardAllowance + Math.min(3, setting('creditHours.maxExtraIfNotGraduating')));
    if (resultingTotalHours <= standardAllowance) fail('the schedule stays within the allowance, so these are not extra hours');
    if (resultingTotalHours > maxTotalHours) fail(`${resultingTotalHours} hours is over the ${maxTotalHours}-hour limit (Req 83)`);
    const requestedAt = hoursAgo(spec.requestedHoursAgo);
    // status (optional): rejected by the Coordinator or withdrawn by the Advisor, never settled (Req 86, 87).
    const closed = [E.DECISION_STATUS.REJECTED, E.DECISION_STATUS.WITHDRAWN].includes(spec.status);
    if (spec.status && !closed) fail('status must be rejected or withdrawn (approved and pending have their own fields)');
    if (closed && (spec.pending || spec.gatewayAttempt || !spec.note || !(spec.decidedHoursAgo < spec.requestedHoursAgo))) {
      fail('a rejected or withdrawn request needs a note, comes after the request and has no payment');
    }
    const approvedAt = spec.pending || closed ? null : hoursAgo(spec.approvedHoursAgo);
    if (!spec.pending && !closed && (approvedAt <= requestedAt || !spec.note)) fail('the approval needs a note and must come after the request (Req 87)');
    if (spec.pending && (spec.approvedHoursAgo !== undefined || spec.note || spec.gatewayAttempt)) fail('a pending request has no approval, note or payment yet');
    const isRepeated = history.some((a) => a.courseCode === course.code);
    const pricePerHour = setting(isRepeated ? 'pricing.repeatedCoursePerHour' : 'pricing.newCoursePerHour');
    const advisorSnap = personSnapshot(advisor);
    const sSnap = studentSnap(student);

    const request = new ExtraHoursRequest({
      term: term._id,
      student: student._id,
      studentSnapshot: sSnap,
      schedule: schedule._id,
      requestedBy: advisorSnap,
      courses: [{
        course: course._id, courseCode: course.code, courseName: course.name, creditHours: course.creditHours, isRepeated, pricePerHour,
      }],
      eligibility: {
        standardAllowance,
        isProbation: false,
        graduatingWithinOneYear,
        bachelorSemester: false,
        maxTotalHours,
        resultingTotalHours,
        passed: true,
        checks: [
          { rule: 'probation_blocked', passed: true, message: 'Not on probation' },
          { rule: 'extra_hours_required', passed: true, message: `${resultingTotalHours} hours is over the ${standardAllowance}-hour allowance` },
          { rule: 'max_34_hours', passed: true },
          { rule: 'plus_3_rule', passed: true, message: `${resultingTotalHours} of at most ${maxTotalHours} hours` },
        ],
      },
      ...(spec.pending || closed ? {
        // Waiting for the Coordinator (Req 86-87): nothing is settled or active yet.
        decision: { status: E.DECISION_STATUS.PENDING },
        settlement: { status: E.SETTLEMENT_STATUS.NOT_APPLICABLE },
        history: [{ to: E.DECISION_STATUS.PENDING, by: advisorSnap, at: requestedAt, note: 'Extra-hours request submitted' }],
      } : {
        decision: { status: E.DECISION_STATUS.APPROVED, note: spec.note, decidedAt: approvedAt, decidedBy: coordinatorSnap },
        settlement: { status: E.SETTLEMENT_STATUS.AWAITING_PAYMENT_CHOICE },
        history: [
          { to: E.DECISION_STATUS.PENDING, by: advisorSnap, at: requestedAt, note: 'Extra-hours request submitted' },
          { from: E.DECISION_STATUS.PENDING, to: E.DECISION_STATUS.APPROVED, by: coordinatorSnap, at: approvedAt, note: spec.note },
          { from: E.SETTLEMENT_STATUS.NOT_APPLICABLE, to: E.SETTLEMENT_STATUS.AWAITING_PAYMENT_CHOICE, by: coordinatorSnap, at: approvedAt, note: 'Awaiting the student’s settlement choice; hours are not active.' },
        ],
      }),
      createdAt: requestedAt,
    });
    if (closed) {
      // As extraHoursService.decideRequest / withdrawRequest record it; the settlement stays not applicable.
      const decidedAt = hoursAgo(spec.decidedHoursAgo);
      const rejected = spec.status === E.DECISION_STATUS.REJECTED;
      const by = rejected ? coordinatorSnap : advisorSnap;
      request.decision = rejected
        ? { status: spec.status, note: spec.note, decidedAt, decidedBy: coordinatorSnap }
        : { status: spec.status };
      request.history.push({ from: E.DECISION_STATUS.PENDING, to: spec.status, by, at: decidedAt, note: spec.note });
      if (rejected) {
        notifications.push(new Notification({
          recipient: student._id,
          type: E.NOTIFICATION_TYPES.EXTRA_HOURS_DECIDED,
          title: 'Extra-hours request rejected',
          message: `Your extra-hours request was rejected. ${spec.note}`,
          entity: { kind: 'ExtraHoursRequest', id: request._id },
          link: '/extra-hours',
          createdAt: decidedAt,
          readAt: decidedAt,
        }));
      }
    }
    if (spec.pending || closed) {
      // Submitting (or closing) a request does not change the workflow (extraHoursService); the student stays on their draft.
      extraHoursRequests.push(request);
      return;
    }
    let lastActionAt = approvedAt;

    // Req 93: a declined / cancelled sandbox payment. Nothing is charged and nothing activates.
    const attempt = spec.gatewayAttempt;
    if (attempt) {
      if (![E.FINANCIAL_RECORD_STATUS.FAILED, E.FINANCIAL_RECORD_STATUS.CANCELLED].includes(attempt.status)) fail('a seeded gateway attempt must be failed or cancelled');
      const chosenAt = hoursAgo(attempt.chosenHoursAgo);
      const at = hoursAgo(attempt.hoursAgo);
      if (!(approvedAt < chosenAt && chosenAt <= at)) fail('the choice and the attempt must come after the approval, in that order');
      const record = new FinancialRecord({
        kind: E.FINANCIAL_RECORD_KINDS.PAYMENT,
        reference: attempt.reference,
        student: student._id,
        studentSnapshot: sSnap,
        extraHoursRequest: request._id,
        term: term._id,
        amount: course.creditHours * pricePerHour,
        status: attempt.status,
        payment: {
          method: E.PAYMENT_METHODS.GATEWAY,
          attempt: 1,
          gatewayProvider: 'stripe_test',
          gatewayTransactionId: attempt.gatewayTransactionId,
          failureReason: attempt.failureReason,
        },
        idempotencyKey: `extra-hours:${request._id}:gateway:1`,
        history: [
          { to: E.FINANCIAL_RECORD_STATUS.INITIATED, by: sSnap, at },
          { from: E.FINANCIAL_RECORD_STATUS.INITIATED, to: attempt.status, at, note: attempt.failureReason },
        ],
        createdAt: at,
      });
      financialRecords.push(record);
      request.set({ settlement: { option: E.SETTLEMENT_OPTIONS.PAY_NOW, status: attempt.status, chosenAt, settledAt: null, activeRecord: null } });
      request.history.push({ from: E.SETTLEMENT_STATUS.AWAITING_PAYMENT_CHOICE, to: attempt.status, by: sSnap, at, note: `${attempt.failureReason} (${attempt.reference})` });
      lastActionAt = at;
    }
    extraHoursRequests.push(request);
    // Req 6, 90: still unsettled (a failed attempt included), so the student must choose or pay.
    student.workflow = workflowFor(
      E.WORKFLOW_STATUS.AWAITING_PAYMENT_CHOICE,
      E.BLOCKING_STEPS.STUDENT_PAYMENT_CHOICE,
      lastActionAt,
      [E.PENDING_REQUEST_TYPES.EXTRA_HOURS],
    );
  });
  assertNone(settlementProblems, 'current extra-hours requests');

  // Seats (Req 22, 30, 76): every schedule takes one seat in each of its sections; no clashes inside a schedule.
  schedules.forEach((schedule) => {
    const blocks = schedule.items.flatMap((i) => COMPONENTS.filter((t) => i.sections[t]).map((t) => {
      const s = sectionById.get(String(i.sections[t]));
      s.assignedCount += 1;
      return { label: sectionLabel(s, i.courseCode), meetings: s.meetings };
    }));
    findClashes(blocks).forEach(({ first, second }) => scheduleProblems.push(`${schedule.studentId}: ${first.label} clashes with ${second.label}`));
  });
  current.sections.filter((s) => s.assignedCount > s.capacity)
    .forEach((s) => scheduleProblems.push(`${courses.find((c) => String(c._id) === String(s.course)).code} ${s.label} has ${s.assignedCount} students for ${s.capacity} seats`));
  // Full slots (Req 22, 25): capacity lowered to the seats taken, the lowest value Req 25 allows.
  (data.fullSections || []).forEach(({ courseCode, type, groupNumber, major, semester }) => {
    const section = sectionOf(courseOf(courseCode).code, type, groupNumber, { major, semester });
    if (!section?.assignedCount) scheduleProblems.push(`full section ${courseCode} ${type} ${groupNumber} (${major} ${semester}) must exist and have students`);
    else section.capacity = section.assignedCount;
  });

  // Req 70, 79: each advising schedule stores what scheduleValidationService reports for it now. Only drafts
  // marked `incomplete` in data.js may have issues; anything Ready for Review or Processed passed Req 80 / 81.
  const approvedRemovalsOf = (student) => (data.mandatoryRemovalRequests || [])
    .filter((r) => r.studentId === student.studentId && r.decision?.status === E.DECISION_STATUS.APPROVED)
    .map((r) => String(courseOf(r.courseCode)._id));
  const offeringById = new Map(current.offerings.map((o) => [String(o._id), o]));
  schedules.filter((s) => s.kind === E.SCHEDULE_KINDS.ADVISING).forEach((schedule) => {
    const student = studentOf(schedule.studentId);
    const history = attemptsByStudent.get(String(student._id)) || [];
    const mandatory = mandatoryCandidates(history, approvedRemovalsOf(student));
    const populated = {
      term: schedule.term,
      credit: schedule.credit,
      items: schedule.items.map((i) => ({
        ...i.toObject(),
        course: { ...courses.find((c) => String(c._id) === String(i.course)).toObject(),
          prerequisites: courses.find((c) => String(c._id) === String(i.course)).prerequisites
            .map((p) => courses.find((c) => String(c._id) === String(p))) },
        offering: offeringById.get(String(i.offering)),
        sections: Object.fromEntries(COMPONENTS.map((t) => [t, i.sections[t] ? sectionById.get(String(i.sections[t])) : null])),
      })),
    };
    const issues = collectScheduleValidationIssues({
      schedule: populated,
      attempts: history,
      mandatory,
      publishedMandatoryCourseIds: mandatory.filter((m) => isPublished(courseOf(m.courseCode).code)).map((m) => m.courseId),
    });
    if (issues.length && !incompleteSchedules.has(schedule)) {
      scheduleProblems.push(`${schedule.studentId}: ${issues.map((i) => i.message).join(' ')}`);
    }
    if (!issues.length && incompleteSchedules.has(schedule)) scheduleProblems.push(`${schedule.studentId}: marked incomplete but has no issues`);
    schedule.validation = { checkedAt: schedule.validation.checkedAt, isComplete: !issues.length, issues };
  });
  // A standard schedule is always a copy of its tutorial's timetable (Req 30, 37).
  standardScheduleOf.forEach((schedule) => {
    const group = groupById.get(String(schedule.standardGroup));
    const key = (list) => list.map((x) => `${x.courseCode}:${COMPONENTS.map((t) => x.sections[t] || '').join(',')}`).sort().join('|');
    const tutorialEntries = group.entries.filter((e) => e.tutorialNumber === schedule.standardTutorial);
    if (key(schedule.items) !== key(tutorialEntries)) scheduleProblems.push(`${schedule.studentId}: schedule does not match tutorial ${schedule.standardTutorial} of its group's template`);
  });
  assertNone(scheduleProblems, 'schedules');

  // Reopening a processed schedule retains its in-progress attempts.
  schedules.filter((s) => s.state === E.SCHEDULE_STATES.PROCESSED || s.lastReopenedAt).forEach((schedule) => {
    const student = studentOf(schedule.studentId);
    schedule.items.forEach((item) => attempts.push(new CourseAttempt({
      student: student._id,
      course: item.course,
      courseCode: item.courseCode,
      courseName: courseOf(item.courseCode).name,
      creditHours: item.creditHours,
      academicYear: term.academicYear,
      season: term.season,
      term: term._id,
      semesterNumber: student.currentSemester,
      attemptType: E.ATTEMPT_TYPES.REGULAR,
      result: E.ATTEMPT_RESULTS.IN_PROGRESS,
      countsInGpa: false,
    })));
  });

  /* ---------------------------------------------------------------- */
  /* Scheduling preferences (Req 57, 58)                               */
  /* ---------------------------------------------------------------- */
  const preferenceProblems = [];
  const preferences = (data.schedulingPreferences || []).map(({ studentId, items, note }) => {
    const student = studentOf(studentId);
    if (student.studentType !== E.STUDENT_TYPES.ADVISING) preferenceProblems.push(`${studentId}: only advising students submit preferences`);
    const majors = student.major === E.MAJORS.UNDECLARED ? ['ALL'] : ['ALL', student.major];
    return new SchedulingPreference({
      student: student._id,
      term: term._id,
      note,
      items: items.map(({ course: code, ...item }) => {
        if (!code) return item;
        const offering = offeringByCode.get(courseOf(code).code);
        // Same course list the preferences page offers: published offerings for the student's major.
        if (!isPublished(courseOf(code).code) || !offering.eligibleGroups.some((g) => majors.includes(g.major))) {
          preferenceProblems.push(`${studentId}: ${code} is not offered to ${student.major} students this term`);
        } else if (!current.sections.some((sec) => String(sec.offering) === String(offering._id) && sec.type === item.componentType
          && sec.groupNumber === item.groupNumber && (!sec.major || sec.major === student.major))) {
          preferenceProblems.push(`${studentId}: ${code} has no ${item.componentType} group ${item.groupNumber}`);
        }
        return { ...item, course: courseOf(code)._id };
      }),
    });
  });
  assertNone(preferenceProblems, 'scheduling preferences');

  /* ---------------------------------------------------------------- */
  /* Exit-exam requests (Req 108-109) and graduation plans (Req 103-113) */
  /* ---------------------------------------------------------------- */
  // A student's remaining courses, with the same rule as graduationPlanService.loadContext: non-elective
  // curriculum courses for their major never attempted, plus failed / unattended courses never passed
  // (in progress counts as passed).
  const planContext = (student) => {
    const majors = student.major === E.MAJORS.UNDECLARED ? ['ALL'] : ['ALL', student.major];
    const doneIds = new Set();
    const failedIds = new Set();
    const seen = new Set();
    attempts.filter((a) => String(a.student) === String(student._id)).forEach((a) => {
      const id = String(a.course);
      seen.add(id);
      if ([E.ATTEMPT_RESULTS.PASSED, E.ATTEMPT_RESULTS.IN_PROGRESS].includes(a.result)) doneIds.add(id);
      else failedIds.add(id);
    });
    doneIds.forEach((id) => failedIds.delete(id));
    const curriculum = courses.filter((c) => !c.isArchived && c.courseType !== E.COURSE_TYPES.ELECTIVE
      && c.placements.some((p) => majors.includes(p.major)));
    const remainingIds = new Set([...failedIds, ...curriculum.map((c) => String(c._id)).filter((id) => !seen.has(id))]);
    const remaining = new Map(courses.filter((c) => remainingIds.has(String(c._id))).map((c) => [String(c._id), {
      id: String(c._id),
      code: c.code,
      creditHours: c.creditHours,
      offeringSeasons: c.offeringSeasons || [],
      prerequisites: (c.prerequisites || []).map(String),
      isFailed: failedIds.has(String(c._id)),
    }]));
    return { remaining, doneIds, failedIds };
  };
  const advisorOf = (student) => advisors.find((a) => String(a._id) === String(student.assignedAdvisor));

  // Req 108: requested by the student's Advisor for their one remaining failed course; pending = no decision.
  const exitExamRequests = [];
  const exitProblems = [];
  (data.exitExamRequests || []).forEach((spec) => {
    const student = studentOf(spec.studentId);
    const course = courseOf(spec.courseCode);
    const advisor = advisorOf(student);
    const fail = (message) => exitProblems.push(`${spec.studentId} ${spec.courseCode}: ${message}`);
    if (student.studentType !== E.STUDENT_TYPES.ADVISING || !advisor) { fail('needs an advising student with an assigned Advisor (Req 108)'); return; }
    const { failedIds, remaining } = planContext(student);
    if (failedIds.size !== 1 || !failedIds.has(String(course._id))) {
      fail(`must be the student's only remaining failed course (remaining failed: ${[...failedIds].map((id) => remaining.get(id)?.code).join(', ') || 'none'})`);
    }
    if (!E.values(E.EXIT_EXAM_JUSTIFICATIONS).includes(spec.justification)) fail(`unknown justification ${spec.justification}`);
    const explanation = String(spec.explanation || '').trim();
    if (explanation.length < 10 || explanation.length > 2000) fail('the explanation must be 10 to 2000 characters');
    const by = personSnapshot(advisor);
    const at = hoursAgo(spec.hoursAgo);
    const exitStatus = spec.status || E.DECISION_STATUS.PENDING;
    const approved = exitStatus === E.DECISION_STATUS.APPROVED;
    // Req 109: decided = approved or rejected, with the Coordinator's note.
    const decided = exitStatus !== E.DECISION_STATUS.PENDING;
    if (![E.DECISION_STATUS.PENDING, E.DECISION_STATUS.APPROVED, E.DECISION_STATUS.REJECTED].includes(exitStatus)) fail('unsupported exit-exam status');
    const decidedAt = decided ? hoursAgo(spec.decidedHoursAgo) : null;
    if (decided && decidedAt <= at) fail('the decision must follow the request');
    const note = spec.note || (approved ? 'Exit exam approved for the graduation plan.' : null);
    if (decided && !note) fail('a decision needs a note (Req 109)');
    const decidedBy = personSnapshot(coordinator);
    exitExamRequests.push(new ExitExamRequest({
      student: student._id,
      studentSnapshot: studentSnap(student),
      course: course._id,
      courseCode: course.code,
      justification: spec.justification,
      explanation,
      requestedBy: by,
      decision: { status: exitStatus, ...(decided ? { decidedAt, decidedBy, note } : {}) },
      history: [
        { to: E.DECISION_STATUS.PENDING, by, at, note: 'Exit exam requested' },
        ...(decided ? [{ from: E.DECISION_STATUS.PENDING, to: exitStatus, by: decidedBy, at: decidedAt, note }] : []),
      ],
      createdAt: at,
    }));
  });
  assertNone(exitProblems, 'exit-exam requests');

  // Req 103-107: built and submitted by the student's Advisor, checked with the API's own plan rules.
  const graduationPlans = [];
  const planProblems = [];
  const planTerms = nextTerms(data.currentTerm);
  const planPolicy = {
    bands: setting('creditHours.standardAllowance'),
    probationPercent: setting('creditHours.probationReductionPercent'),
    maxTotal: setting('creditHours.maxTotal'),
    approvedHoursByTerm: {},
  };
  (data.graduationPlans || []).forEach((spec) => {
    const student = studentOf(spec.studentId);
    const advisor = advisorOf(student);
    const fail = (message) => planProblems.push(`${spec.studentId}: ${message}`);
    if (student.studentType !== E.STUDENT_TYPES.ADVISING || !advisor) { fail('needs an advising student with an assigned Advisor (Req 103)'); return; }
    if (![E.GRADUATION_PLAN_STATUS.DRAFT, E.GRADUATION_PLAN_STATUS.SUBMITTED, E.GRADUATION_PLAN_STATUS.ACCEPTED].includes(spec.status)) fail('unknown plan status');
    // A draft was either never submitted, or submitted and rejected (Req 113: back to a draft, decision kept).
    const isDraft = spec.status === E.GRADUATION_PLAN_STATUS.DRAFT;
    const rejected = isDraft && spec.rejectedHoursAgo != null;
    if (isDraft && (spec.submittedHoursAgo != null) !== rejected) fail('a draft is submitted only if it was then rejected');
    if (rejected && !spec.rejectionNote) fail('a rejection needs a note (Req 113)');
    const ctx = planContext(student);
    const exitRequest = spec.exitExamCourse ? exitExamRequests.find((request) =>
      String(request.student) === String(student._id) && request.courseCode === spec.exitExamCourse
      && request.decision.status === E.DECISION_STATUS.APPROVED) : null;
    if (spec.exitExamCourse && !exitRequest) fail('the plan requires an approved exit-exam request');
    const { issues, terms } = validatePlan({
      student,
      terms: spec.terms.map((t) => ({ ...planTerms[t.term], courseIds: t.courses.map((code) => String(courseOf(code)._id)) })),
      remaining: ctx.remaining,
      doneIds: ctx.doneIds,
      exitCourseId: exitRequest ? String(exitRequest.course) : null,
      allowedTerms: planTerms,
      policy: planPolicy,
    });
    // A never-submitted draft may still have unplaced courses (saveDraft allows 'unassigned'); a submitted plan may not.
    issues.filter((issue) => !(isDraft && !rejected && issue.code === 'unassigned')).forEach((issue) => fail(issue.message));
    const by = personSnapshot(advisor);
    const createdAt = hoursAgo(spec.createdHoursAgo);
    const submitted = spec.submittedHoursAgo != null;
    const submittedAt = submitted ? hoursAgo(spec.submittedHoursAgo) : undefined;
    if (submitted && submittedAt <= createdAt) fail('the plan must be submitted after it was created');
    if (!isDraft && !submitted) fail('a submitted or accepted plan needs submittedHoursAgo');
    const accepted = spec.status === E.GRADUATION_PLAN_STATUS.ACCEPTED;
    const decidedAt = accepted ? hoursAgo(spec.decidedHoursAgo) : (rejected ? hoursAgo(spec.rejectedHoursAgo) : null);
    if ((accepted || rejected) && decidedAt <= submittedAt) fail('the decision must come after the plan was submitted');
    const coordinatorSnapshot = personSnapshot(coordinator);
    if (accepted) student.graduatingWithinOneYear = true;
    graduationPlans.push(new GraduationPlan({
      student: student._id,
      studentSnapshot: studentSnap(student),
      createdBy: by,
      status: spec.status,
      exitExamRequest: exitRequest?._id ?? null,
      exitExamCourse: exitRequest?.course ?? null,
      terms: terms.map((t) => ({
        academicYear: t.academicYear,
        season: t.season,
        creditHourLimit: t.creditHourLimit,
        courses: t.courses.map((c) => ({ course: c.id, courseCode: c.code, creditHours: c.creditHours })),
      })),
      ...(submitted ? { submittedAt } : {}),
      ...(accepted ? { decision: { status: E.DECISION_STATUS.APPROVED, decidedBy: coordinatorSnapshot, decidedAt, note: 'Plan accepted' } } : {}),
      ...(rejected ? { decision: { status: E.DECISION_STATUS.REJECTED, decidedBy: coordinatorSnapshot, decidedAt, note: spec.rejectionNote } } : {}),
      history: [
        { to: E.GRADUATION_PLAN_STATUS.DRAFT, by, at: createdAt },
        ...(submitted ? [{ from: E.GRADUATION_PLAN_STATUS.DRAFT, to: E.GRADUATION_PLAN_STATUS.SUBMITTED, by, at: submittedAt, note: 'Plan submitted' }] : []),
        ...(accepted ? [{ from: E.GRADUATION_PLAN_STATUS.SUBMITTED, to: E.GRADUATION_PLAN_STATUS.ACCEPTED, by: coordinatorSnapshot, at: decidedAt, note: 'Plan accepted' }] : []),
        // As graduationPlanReviewService records a rejection: history says rejected, the plan is a draft again.
        ...(rejected ? [{ from: E.GRADUATION_PLAN_STATUS.SUBMITTED, to: E.GRADUATION_PLAN_STATUS.REJECTED, by: coordinatorSnapshot, at: decidedAt, note: spec.rejectionNote }] : []),
      ],
      createdAt,
    }));
    if (exitRequest) exitRequest.graduationPlan = graduationPlans.at(-1)._id;
  });
  assertNone(planProblems, 'graduation plans');

  /* ---------------------------------------------------------------- */
  /* Summer course registration (Sprint 3 extra feature)               */
  /* ---------------------------------------------------------------- */
  // Summer courses open for registration, with students who already paid their deposit (by card, so no wallet
  // movement). Registrants are eligible as the app decides (summerService.summerIneligibility): course offered in
  // summer, for their major, not passed, prerequisites passed. Ziad Samir is kept free for the demo.
  const summerTerm = testTerms.find((t) => t.season === E.SEASONS.SUMMER);
  const summerPrice = Number(settings.find((s) => s.key === 'pricing.summerPerHour')?.value ?? 3000);
  const summerOfferings = [];
  const summerRegistrations = [];
  const summerProblems = [];
  const passedBy = new Map();
  attempts.filter((a) => a.result === E.ATTEMPT_RESULTS.PASSED).forEach((a) => {
    const key = String(a.student);
    if (!passedBy.has(key)) passedBy.set(key, new Set());
    passedBy.get(key).add(String(a.course));
  });
  const summerEligible = (course, student) => {
    const passed = passedBy.get(String(student._id)) || new Set();
    const majors = course.placements.map((p) => p.major);
    return student.accountStatus === E.ACCOUNT_STATUS.ACTIVE && student.enrollmentStatus !== E.ENROLLMENT_STATUS.INACTIVE
      && course.offeringSeasons.includes(E.SEASONS.SUMMER)
      && (!majors.length || majors.includes('ALL') || majors.includes(student.major))
      && !passed.has(String(course._id))
      && (course.prerequisites || []).every((p) => passed.has(String(p)));
  };
  (data.summerCoursesPlan || []).forEach((spec) => {
    const course = courseOf(spec.code);
    if (!summerTerm || !course) { summerProblems.push(`summer course ${spec.code}: no summer term or course`); return; }
    const price = course.creditHours * summerPrice;
    const offering = new models.SummerOffering({
      term: summerTerm._id, round: spec.round, course: course._id, courseCode: course.code, courseName: course.name,
      creditHours: course.creditHours, maxStudents: spec.maxStudents, pricePerHour: summerPrice, price, deposit: price / 2,
      registeredCount: 0, createdBy: personSnapshot(administrator),
      // One doctor and one TA who already teach the course in another term.
      instructors: E.values(E.INSTRUCTOR_KINDS).flatMap((kind) => [...current.offerings, ...past.flatMap((p) => p.offerings)]
        .filter((o) => String(o.course) === String(course._id)).flatMap((o) => o.instructors)
        .filter((i) => i.kind === kind && i.instructorId).slice(0, 1)
        .map((i) => ({ instructorId: i.instructorId, kind: i.kind, fullName: i.fullName, email: i.email }))),
    });
    const takers = allStudents.filter((s) => s.studentId !== '58-7531' && summerEligible(course, s)).slice(0, spec.registered);
    if (takers.length < spec.registered) summerProblems.push(`summer course ${spec.code}: only ${takers.length} eligible students for ${spec.registered} registrations`);
    takers.forEach((student, index) => {
      const at = new Date(Date.now() - (takers.length - index) * 3 * 3600 * 1000);
      summerRegistrations.push(new models.SummerRegistration({
        summerOffering: offering._id, term: summerTerm._id, round: spec.round, student: student._id,
        studentSnapshot: personSnapshot(student), courseCode: course.code, creditHours: course.creditHours,
        deposit: price / 2, balance: price / 2, status: E.SUMMER_REGISTRATION_STATUS.REGISTERED, registeredAt: at,
        payments: [{
          kind: E.SUMMER_PAYMENT_KINDS.DEPOSIT, method: E.PAYMENT_METHODS.GATEWAY, amount: price / 2,
          status: E.SUMMER_PAYMENT_STATUS.SUCCEEDED, reference: `SUM-SEED-${course.code.replace(' ', '')}-${index + 1}`, paidAt: at,
        }],
      }));
    });
    offering.registeredCount = takers.length;
    summerOfferings.push(offering);
  });
  assertNone(summerProblems, 'summer courses');

  // The slot-change edge-case fixtures (EDGE 951-954, the Slot Edge accounts) are test-only: they are not part
  // of this seed, because their CS 7 courses would join every CS 7 template. Add them with
  // `node src/seed/slotChangeEdgeCases.js` (see slotChangeEdgeCases.md).

  // Sprint 3 bachelor topic selection (Bachleor.md): the next term's cycle, its topics, R60 registrations.
  const bachelor = buildBachelorSeed({
    now, currentTerm: term, terms: [term, ...testTerms], students: allStudents, advisors, coordinator, instructors, courses, attemptsByStudent, probationThreshold,
  });
  assertNone(bachelor.problems, 'bachelor topics');

  return {
    Setting: settings,
    Program: programs,
    AcademicTerm: [term, ...testTerms],
    Course: courses,
    Instructor: [...instructors, ...bachelor.instructors],
    User: users,
    CourseAttempt: attempts,
    TermStanding: standings,
    ExtraHoursRequest: extraHoursRequests,
    FinancialRecord: financialRecords,
    WalletTransaction: walletTransactions,
    Notification: [...notifications, ...bachelor.notifications],
    CourseOffering: [...current.offerings, ...past.flatMap((p) => p.offerings)],
    Section: [...current.sections, ...past.flatMap((p) => p.sections)],
    ScheduleGroup: scheduleGroups,
    Schedule: schedules,
    ScheduleActivity: activities,
    SwapRequest: swaps,
    SlotChangeRequest: slotChanges,
    MandatoryCourseRemovalRequest: removalRequests,
    ExitExamRequest: exitExamRequests,
    GraduationPlan: graduationPlans,
    SchedulingPreference: preferences,
    SummerOffering: summerOfferings,
    SummerRegistration: summerRegistrations,
    BachelorCycle: bachelor.cycles,
    BachelorTopic: bachelor.topics,
    BachelorProposal: bachelor.proposals,
    BachelorRanking: bachelor.rankings,
  };
}

// Does a document fall under a partial index? Supports the filter forms the models use:
// equality, { $type: 'string' } and { $in: [...] }.
function matchesPartialFilter(doc, filter = {}) {
  return Object.entries(filter).every(([path, cond]) => {
    const value = doc.get(path);
    if (cond && typeof cond === 'object' && '$type' in cond) {
      if (cond.$type === 'objectId') return value instanceof mongoose.Types.ObjectId;
      return cond.$type === 'string' && typeof value === 'string';
    }
    if (cond && typeof cond === 'object' && '$in' in cond) return cond.$in.includes(value);
    return String(value) === String(cond);
  });
}

// Unique indexes are enforced by MongoDB on insert, not by validate(); check them here so a
// duplicate fails `seed:check` instead of failing halfway through `npm run seed`.
function checkUniqueIndexes(groups) {
  const errors = [];
  Object.entries(groups).forEach(([name, docs]) => {
    models[name].schema.indexes().filter(([, options]) => options.unique).forEach(([fields, options]) => {
      const caseInsensitive = options.collation?.strength <= 2;
      const seen = new Map();
      docs.filter((doc) => matchesPartialFilter(doc, options.partialFilterExpression)).forEach((doc) => {
        const key = JSON.stringify(Object.keys(fields).map((path) => {
          const value = doc.get(path) ?? null;
          return caseInsensitive && typeof value === 'string' ? value.toLowerCase() : String(value);
        }));
        if (seen.has(key)) errors.push(`${name} ${options.name || Object.keys(fields).join('+')}: duplicate ${key}`);
        seen.set(key, doc);
      });
    });
  });
  if (errors.length) throw new Error(`Seed data breaks unique indexes:\n  ${errors.join('\n  ')}`);
}

async function validateAll(groups) {
  const errors = [];
  await Promise.all(Object.values(groups).flat().map((doc) => doc.validate().catch((err) => {
    errors.push(`${doc.constructor.modelName} ${doc.code || doc.email || doc.key || doc._id}: ${err.message}`);
  })));
  if (errors.length) throw new Error(`Invalid seed data:\n  ${errors.join('\n  ')}`);
  checkUniqueIndexes(groups);
}

async function wipeDatabase() {
  // One call per collection; Student/Staff live in the `users` collection with User.
  const bases = [...new Set(Object.values(models).map((m) => m.baseModelName || m.modelName))];
  for (const name of bases) {
    // Native driver call: a full reset must skip model guards such as "section has
    // assigned students" or the append-only ScheduleActivity rule.
    // eslint-disable-next-line no-await-in-loop
    await models[name].collection.deleteMany({});
  }
}

// Which student account to log in as for what: ID, name, type, standing, advisor, workflow status.
function printStudents(groups) {
  const users = groups.User;
  const nameOf = (id) => users.find((u) => String(u._id) === String(id))?.fullName || '-';
  const rows = users.filter((u) => u.studentId).map((s) => [
    s.studentId,
    s.fullName,
    `${s.studentType}${s.accountStatus === E.ACCOUNT_STATUS.INACTIVE ? ' (deactivated)' : ''}`,
    `${s.major} ${s.currentSemester}`,
    s.academicStanding,
    s.studentType === E.STUDENT_TYPES.ADVISING ? nameOf(s.assignedAdvisor) : '-',
    E.WORKFLOW_STATUS_LABELS[s.workflow?.status] || 'No schedule yet',
  ]);
  const widths = rows[0].map((_, i) => Math.max(...rows.map((r) => String(r[i]).length)));
  console.log('Students:');
  rows.forEach((r) => console.log(`  ${r.map((c, i) => String(c).padEnd(widths[i])).join('  ')}`));
}

async function main() {
  const groups = await buildDocuments();
  await validateAll(groups);
  printStudents(groups);
  console.log('Extra-hours financial records (student ID | request ID | reference | status):');
  groups.FinancialRecord.forEach((record) => {
    console.log(`  ${record.studentSnapshot.studentId} | ${record.extraHoursRequest} | ${record.reference} | ${record.status}`);
  });

  const counts = Object.entries(groups).map(([name, docs]) => `${name}: ${docs.length}`).join(', ');
  if (DRY_RUN) {
    console.log(`Dry run OK. All documents are valid (${counts}). Database not touched.`);
    return;
  }

  const conn = await connectDB();
  // MONGO_URI points at the shared team cluster; each member wipes only their own usms_<name> database.
  if (!/^usms_/i.test(conn.name) && !process.argv.includes('--any-db')) {
    throw new Error(`Refusing to wipe database "${conn.name}": seed only your own usms_<name> database `
      + '(set the database name in MONGO_URI), or pass --any-db if you are sure.');
  }
  console.log(`Connected to database "${conn.name}". Wiping app collections...`);
  await wipeDatabase();
  await syncAllIndexes();
  for (const [name, docs] of Object.entries(groups)) {
    // eslint-disable-next-line no-await-in-loop
    await models[name].insertMany(docs);
  }
  console.log(`Seeded ${counts}.`);
  console.log(`Log in as coordinator@guc.edu.eg, admin@guc.edu.eg, any advisor or student. Password: ${PASSWORD}`);
}

main()
  .catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
