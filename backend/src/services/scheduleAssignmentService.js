/**
 * Req 30: assign or reassign NORMAL students to a standard schedule group. "A student's processed
 * schedule is created from the assigned group's published template."
 *
 * Each student has one Schedule per term (kind 'standard'): standardGroup + items copied from the
 * template with toScheduleItems(), state 'processed'. Seats move with seatService. A whole batch is
 * one transaction, so either every student moves or nobody does.
 *
 * Typical use:
 *   const group = await loadTemplate(id);
 *   await assertGroupAssignable(group);
 *   const students = await checkStudents(group, readStudentIds(req.body.studentIds));
 *   const results = await assignStudentsToGroup(group, students, req.user);
 */
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import {
  Schedule, ScheduleActivity, ScheduleGroup, Student, SwapRequest,
} from '../models/index.js';
import { STUDENT_ID } from '../models/User.js';
import httpError from '../utils/httpError.js';
import personSnapshot from '../utils/personSnapshot.js';
import { addSeatDeltas, adjustSeats } from './seatService.js';
import { checkStoredTemplate, cohortName, toScheduleItems } from './scheduleGroupService.js';
import { assertTermNotEnded } from './termService.js';

const COMPONENTS = E.values(E.COMPONENT_TYPES);
const MAX_STUDENTS_PER_REQUEST = 200;

/** What happened to each student (response only, never stored). */
export const ASSIGNMENT_RESULTS = Object.freeze({
  ASSIGNED: 'assigned', REASSIGNED: 'reassigned', UNCHANGED: 'unchanged',
});

/** Every section id used by schedule items or template entries (populated or not). */
export const sectionIdsOf = (list = []) => list.flatMap((x) => COMPONENTS
  .map((t) => x.sections?.[t]?._id || x.sections?.[t])
  .filter(Boolean)
  .map(String));

export const groupRef = (g) => (g ? { id: String(g._id), name: cohortName(g.major, g.semester, g.groupNumber) } : null);

/* ------------------------------------------------------------------ */
/* Checks                                                              */
/* ------------------------------------------------------------------ */

/** Validates { studentIds: ['62-1101', ...] } (GUC student IDs). Duplicates are ignored. */
export function readStudentIds(value) {
  if (!Array.isArray(value) || !value.length) throw httpError(400, 'Choose at least one student (studentIds)');
  const ids = [...new Set(value.map((v) => String(v ?? '').trim()))];
  if (ids.length > MAX_STUDENTS_PER_REQUEST) {
    throw httpError(400, `Assign at most ${MAX_STUDENTS_PER_REQUEST} students at a time`);
  }
  const bad = ids.filter((id) => !STUDENT_ID.test(id));
  if (bad.length) throw httpError(400, `Invalid student ID: ${bad.join(', ')}. Student IDs look like 64-12345`);
  return ids;
}

/** Students can join a group only while it is published, its term is running and it is still complete and clash-free. */
export async function assertGroupAssignable(group) {
  if (group.status !== E.PUBLICATION_STATUS.PUBLISHED) {
    throw httpError(409, 'Publish this template before assigning students to it');
  }
  assertTermNotEnded(group.term);
  const { issues } = await checkStoredTemplate(group);
  if (issues.length) {
    throw httpError(409, `Students cannot be assigned until this template is fixed: ${issues[0].message}`, issues);
  }
}

/**
 * Loads the students and checks that each one can be placed in this group. Every problem is
 * collected, then thrown together as one 400 with details [{ studentId, message }].
 * Returns the Student documents in the order given.
 */
export async function checkStudents(group, studentIds) {
  const termId = group.term._id || group.term;
  const students = await Student.find({ studentId: { $in: studentIds } });
  const byId = new Map(students.map((s) => [s.studentId, s]));
  const userIds = students.map((s) => s._id);
  const [schedules, openSwaps] = await Promise.all([
    Schedule.find({ student: { $in: userIds }, term: termId }).select('student kind standardGroup').lean(),
    SwapRequest.find({ requester: { $in: userIds }, term: termId, status: E.SWAP_STATUS.OPEN }).select('requester').lean(),
  ]);
  const scheduleOf = new Map(schedules.map((s) => [String(s.student), s]));
  const swapping = new Set(openSwaps.map((s) => String(s.requester)));
  const cohort = cohortName(group.major, group.semester);

  const problems = [];
  studentIds.forEach((id) => {
    const s = byId.get(id);
    const fail = (message) => problems.push({ studentId: id, message: `${id}${s ? ` ${s.fullName}` : ''}: ${message}` });
    if (!s) return fail('no student has this ID');
    if (s.studentType !== E.STUDENT_TYPES.NORMAL) return fail('is an advising student, so an advisor builds their schedule');
    if (!s.isActive) return fail('account is deactivated');
    if (s.enrollmentStatus !== E.ENROLLMENT_STATUS.ACTIVE) return fail('is not currently enrolled');
    if (s.major !== group.major || s.currentSemester !== group.semester) {
      return fail(`is ${s.major} semester ${s.currentSemester}, but this group is for ${cohort}`);
    }
    const schedule = scheduleOf.get(String(s._id));
    if (schedule?.kind === E.SCHEDULE_KINDS.ADVISING) return fail('already has an advising schedule this term');
    const isMove = schedule?.standardGroup && String(schedule.standardGroup) !== String(group._id);
    if (isMove && swapping.has(String(s._id))) {
      return fail('has an open schedule swap request; it must be completed, withdrawn or expire first');
    }
    return null;
  });

  if (problems.length) {
    const shown = problems.slice(0, 3).map((p) => p.message).join('; ');
    const more = problems.length > 3 ? `; and ${problems.length - 3} more` : '';
    throw httpError(400, `No students were assigned. ${shown}${more}`, problems);
  }
  return studentIds.map((id) => byId.get(id));
}

/* ------------------------------------------------------------------ */
/* Assigning                                                           */
/* ------------------------------------------------------------------ */

/**
 * Places the students in the group in one transaction. New students take a seat in every section;
 * reassigned students only move the sections that differ (shared lectures keep their seat).
 * Students already in the group are left untouched. Each moved student gets:
 *   - their Schedule created or replaced from the template (revision + 1 on reassignment)
 *   - a ScheduleActivity entry (group_assigned / group_reassigned)
 *   - Student.workflow = Schedule Assigned for this term
 * Returns [{ studentId, fullName, action, fromGroup }] (action: ASSIGNMENT_RESULTS).
 */
export async function assignStudentsToGroup(group, students, staff) {
  const termId = group.term._id || group.term;
  const toGroup = groupRef(group);
  const groupSections = sectionIdsOf(group.entries);
  const actor = personSnapshot(staff);
  let results = [];

  const session = await mongoose.startSession();
  try {
    // Everything is read again inside the transaction: if two coordinators collide, MongoDB retries
    // this function and the retry sees the other coordinator's changes.
    await session.withTransaction(async () => {
      const now = new Date();
      const schedules = await Schedule.find({
        student: { $in: students.map((s) => s._id) }, term: termId, kind: E.SCHEDULE_KINDS.STANDARD,
      }).session(session).lean();
      const scheduleOf = new Map(schedules.map((s) => [String(s.student), s]));
      const oldGroups = await ScheduleGroup.find({ _id: { $in: schedules.map((s) => s.standardGroup).filter(Boolean) } })
        .select('major semester groupNumber').session(session).lean();
      const oldGroupById = new Map(oldGroups.map((g) => [String(g._id), g]));

      const deltas = new Map();
      results = students.map((student) => {
        const schedule = scheduleOf.get(String(student._id)) || null;
        let action = ASSIGNMENT_RESULTS.ASSIGNED;
        if (schedule?.standardGroup) {
          action = String(schedule.standardGroup) === String(group._id)
            ? ASSIGNMENT_RESULTS.UNCHANGED
            : ASSIGNMENT_RESULTS.REASSIGNED;
        }
        if (action !== ASSIGNMENT_RESULTS.UNCHANGED) {
          addSeatDeltas(deltas, schedule ? sectionIdsOf(schedule.items) : [], groupSections);
        }
        const from = schedule?.standardGroup ? oldGroupById.get(String(schedule.standardGroup)) : null;
        return { student, schedule, action, fromGroup: groupRef(from) };
      });
      await adjustSeats(deltas, session);

      const moved = results.filter((r) => r.action !== ASSIGNMENT_RESULTS.UNCHANGED);
      if (!moved.length) return;

      const fromTemplate = {
        standardGroup: group._id,
        items: toScheduleItems(group, staff._id),
        state: E.SCHEDULE_STATES.PROCESSED,
        processedAt: now,
        processedBy: actor,
      };
      // eslint-disable-next-line no-restricted-syntax
      for (const r of moved) {
        if (r.schedule) {
          // eslint-disable-next-line no-await-in-loop
          await Schedule.updateOne({ _id: r.schedule._id }, { $set: fromTemplate, $inc: { revision: 1 } }, { session });
          r.scheduleId = r.schedule._id;
          r.revision = (r.schedule.revision || 1) + 1;
        } else {
          // eslint-disable-next-line no-await-in-loop
          const [created] = await Schedule.create([{
            student: r.student._id,
            studentId: r.student.studentId,
            term: termId,
            kind: E.SCHEDULE_KINDS.STANDARD,
            createdBy: actor,
            ...fromTemplate,
          }], { session });
          r.scheduleId = created._id;
          r.revision = created.revision;
        }
      }

      await ScheduleActivity.insertMany(moved.map((r) => ({
        student: r.student._id,
        studentId: r.student.studentId,
        studentName: r.student.fullName,
        schedule: r.scheduleId,
        term: termId,
        scheduleRevision: r.revision,
        action: r.action === ASSIGNMENT_RESULTS.REASSIGNED
          ? E.SCHEDULE_ACTIVITY_ACTIONS.GROUP_REASSIGNED
          : E.SCHEDULE_ACTIVITY_ACTIONS.GROUP_ASSIGNED,
        actor,
        details: { fromGroup: r.fromGroup, toGroup },
        at: now,
      })), { session });

      // Normal-student workflow status (Req 6, 122). There is no workflowService yet, so it is set here.
      await Student.updateMany({ _id: { $in: moved.map((r) => r.student._id) } }, {
        $set: {
          workflow: {
            term: termId,
            status: E.WORKFLOW_STATUS.SCHEDULE_ASSIGNED,
            blockingStep: null,
            pendingRequestTypes: [],
            updatedAt: now,
          },
        },
      }, { session });
    });
  } finally {
    await session.endSession();
  }

  return results.map((r) => ({
    studentId: r.student.studentId,
    fullName: r.student.fullName,
    action: r.action,
    fromGroup: r.fromGroup,
  }));
}

/** "CS 5 group 2: 2 assigned, 1 reassigned, 1 already in this group" */
export function assignmentSummary(group, results) {
  const count = (action) => results.filter((r) => r.action === action).length;
  const parts = [
    [count(ASSIGNMENT_RESULTS.ASSIGNED), 'assigned'],
    [count(ASSIGNMENT_RESULTS.REASSIGNED), 'reassigned'],
    [count(ASSIGNMENT_RESULTS.UNCHANGED), 'already in this group'],
  ].filter(([n]) => n).map(([n, what]) => `${n} ${what}`);
  return `${groupRef(group).name}: ${parts.join(', ')}`;
}
