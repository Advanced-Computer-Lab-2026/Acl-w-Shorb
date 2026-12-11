/**
 * Req 30: assign or reassign NORMAL students to a standard schedule group and one of its tutorials.
 * "A student's processed schedule is created from the assigned group's published template."
 *
 * Each student has one Schedule per term (kind 'standard'): standardGroup + standardTutorial, and
 * items copied from that tutorial's timetable with toScheduleItems(), state 'processed'. Seats move
 * with seatService. A whole batch is one transaction, so either every student moves or nobody does.
 *
 * Typical use:
 *   const group = await loadTemplate(id);
 *   await assertGroupAssignable(group);
 *   const tutorial = readTutorialNumber(group, req.body.tutorialNumber);
 *   const students = await checkStudents(group, tutorial, readStudentIds(req.body.studentIds));
 *   const results = await assignStudentsToGroup(group, tutorial, students, req.user);
 *
 * A course the student already passed in another term (for example in summer) is left out: they follow the rest of
 * the tutorial's timetable and take no seat in that course (itemsWithout). Template edits keep it out.
 *
 * When a published template's timetable is edited (Req 29), saveTemplateAndSyncSchedules() saves it and
 * updates every student in the group in the same transaction. Reading: groupStudents(), groupCandidates().
 */
import mongoose from 'mongoose';
import { notify } from './notificationService.js';
import * as E from '../constants/index.js';
import {
  AcademicTerm, Schedule, ScheduleActivity, ScheduleGroup, Student, SwapRequest,
} from '../models/index.js';
import { STUDENT_ID } from '../models/User.js';
import httpError from '../utils/httpError.js';
import personSnapshot from '../utils/personSnapshot.js';
import { addSeatDeltas, adjustSeats } from './seatService.js';
import {
  checkStoredTemplate, cohortName, placementName, toScheduleItems,
} from './scheduleGroupService.js';
import { assertTermNotEnded } from './termService.js';
import { passedOutsideTerm } from './passedCourses.js';

const COMPONENTS = E.values(E.COMPONENT_TYPES);
const MAX_STUDENTS_PER_REQUEST = 200;
const MAX_CANDIDATES = 200;

/** What happened to each student (response only, never stored). */
export const ASSIGNMENT_RESULTS = Object.freeze({
  ASSIGNED: 'assigned', REASSIGNED: 'reassigned', UNCHANGED: 'unchanged',
});

/** Every section id used by schedule items or template entries (populated or not). */
export const sectionIdsOf = (list = []) => list.flatMap((x) => COMPONENTS
  .map((t) => x.sections?.[t]?._id || x.sections?.[t])
  .filter(Boolean)
  .map(String));

/** { id, name, tutorialNumber } of a group (and tutorial), e.g. "CS 5 group 1 tutorial 3". */
export const groupRef = (g, tutorialNumber = null) => (g ? {
  id: String(g._id), name: placementName(g.major, g.semester, g.groupNumber, tutorialNumber), tutorialNumber: tutorialNumber ?? null,
} : null);

const samePlace = (schedule, group, tutorialNumber) => Boolean(schedule?.standardGroup)
  && String(schedule.standardGroup) === String(group._id)
  && (schedule.standardTutorial ?? null) === (tutorialNumber ?? null);

// A student's items: the tutorial's timetable without the courses they already passed (ids).
const itemsWithout = (items, passed) => (passed?.size ? items.filter((i) => !passed.has(String(i.course))) : items);

// Swap requests that still count: open AND before their deadline (nothing marks them expired yet).
const openSwapsOf = (studentIds, termId) => SwapRequest.find({
  requester: { $in: studentIds }, term: termId, status: E.SWAP_STATUS.OPEN, expiresAt: { $gt: new Date() },
}).select('requester').lean();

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
  const bad = ids.filter((id) => !STUDENT_ID.test(id)).map((id) => id || '(empty)');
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
 * Loads the students and checks that each one can be placed in this group's tutorial. Every problem
 * is collected, then thrown together as one 400 with details [{ studentId, message }].
 * Returns the Student documents in the order given.
 */
export async function checkStudents(group, tutorialNumber, studentIds) {
  const termId = group.term._id || group.term;
  const students = await Student.find({ studentId: { $in: studentIds } });
  const byId = new Map(students.map((s) => [s.studentId, s]));
  const userIds = students.map((s) => s._id);
  const [schedules, openSwaps] = await Promise.all([
    Schedule.find({ student: { $in: userIds }, term: termId }).select('student kind standardGroup standardTutorial').lean(),
    openSwapsOf(userIds, termId),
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
    const isMove = schedule?.standardGroup && !samePlace(schedule, group, tutorialNumber);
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
 * Places the students in the group's tutorial in one transaction. New students take a seat in every
 * section; reassigned students only move the sections that differ (a move to another tutorial of the
 * same group keeps its lecture seats). Students already in that tutorial are left untouched.
 * Each moved student gets:
 *   - their Schedule created or replaced from the template, without the courses they already passed
 *     (revision + 1 on reassignment)
 *   - a ScheduleActivity entry (group_assigned / group_reassigned)
 *   - Student.workflow = Schedule Assigned for this term
 * Returns [{ studentId, fullName, action, fromGroup }] (action: ASSIGNMENT_RESULTS).
 */
export async function assignStudentsToGroup(group, tutorialNumber, students, staff) {
  const termId = group.term._id || group.term;
  const isCurrentTerm = Boolean(group.term.isCurrent); // loadTemplate() populates the term
  const actor = personSnapshot(staff);
  let results = [];

  const session = await mongoose.startSession();
  try {
    // Everything is read again inside the transaction: if two coordinators collide, MongoDB retries
    // this function and the retry sees the other coordinator's changes.
    await session.withTransaction(async () => {
      const now = new Date();
      // The template as it is now (an edit may have finished since `group` was loaded).
      const current = await ScheduleGroup.findById(group._id)
        .populate({ path: 'entries.course', select: 'code creditHours', options: { session } })
        .session(session);
      if (current?.status !== E.PUBLICATION_STATUS.PUBLISHED) throw httpError(409, 'This template is no longer published');
      if (tutorialNumber != null && !current.tutorialNumbers.includes(tutorialNumber)) {
        throw httpError(409, `This template no longer has tutorial ${tutorialNumber}`);
      }
      const toGroup = groupRef(current, tutorialNumber);
      const groupItems = toScheduleItems(current, tutorialNumber, staff._id);
      const passed = await passedOutsideTerm(students.map((s) => s._id), termId, session);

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
          action = samePlace(schedule, group, tutorialNumber)
            ? ASSIGNMENT_RESULTS.UNCHANGED
            : ASSIGNMENT_RESULTS.REASSIGNED;
        }
        const items = itemsWithout(groupItems, passed.get(String(student._id)));
        if (action !== ASSIGNMENT_RESULTS.UNCHANGED) {
          addSeatDeltas(deltas, schedule ? sectionIdsOf(schedule.items) : [], sectionIdsOf(items));
        }
        const from = schedule?.standardGroup ? oldGroupById.get(String(schedule.standardGroup)) : null;
        return { student, schedule, action, items, fromGroup: groupRef(from, schedule?.standardTutorial) };
      });

      const moved = results.filter((r) => r.action !== ASSIGNMENT_RESULTS.UNCHANGED);
      if (!moved.length) return;

      // Writing to the groups makes a template edit running at the same moment conflict with this
      // transaction, so one of them is retried with fresh data (see ScheduleGroup.studentsChangedAt).
      const touchedGroups = [group._id, ...moved.map((r) => r.schedule?.standardGroup).filter(Boolean)];
      await ScheduleGroup.updateMany(
        { _id: { $in: touchedGroups } },
        { $set: { studentsChangedAt: now } },
        { session, timestamps: false },
      );
      await adjustSeats(deltas, session);

      const fromTemplate = {
        standardGroup: group._id,
        standardTutorial: tutorialNumber ?? null,
        state: E.SCHEDULE_STATES.PROCESSED,
        processedAt: now,
        processedBy: actor,
      };
      // eslint-disable-next-line no-restricted-syntax
      for (const r of moved) {
        if (r.schedule) {
          // eslint-disable-next-line no-await-in-loop
          await Schedule.updateOne({ _id: r.schedule._id }, { $set: { ...fromTemplate, items: r.items }, $inc: { revision: 1 } }, { session });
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
            items: r.items,
          }], { session });
          r.scheduleId = created._id;
          r.revision = created.revision;
        }
        await notify(E.NOTIFICATION_TYPES.SCHEDULE_PROCESSED, {
          studentId: r.student._id, entity: { kind: 'Schedule', id: r.scheduleId }, occurrence: r.revision,
          message: 'Your group-based schedule has been processed and is available in My Schedule.',
        }, { session });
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
      // Student.workflow describes the CURRENT term only, so preparing another term's groups leaves it alone.
      if (!isCurrentTerm) return;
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

/** "CS 5 group 2 tutorial 6: 2 assigned, 1 reassigned, 1 already in this tutorial" */
export function assignmentSummary(group, tutorialNumber, results) {
  const count = (action) => results.filter((r) => r.action === action).length;
  const parts = [
    [count(ASSIGNMENT_RESULTS.ASSIGNED), 'assigned'],
    [count(ASSIGNMENT_RESULTS.REASSIGNED), 'reassigned'],
    [count(ASSIGNMENT_RESULTS.UNCHANGED), `already in this ${tutorialNumber ? 'tutorial' : 'group'}`],
  ].filter(([n]) => n).map(([n, what]) => `${n} ${what}`);
  return `${groupRef(group, tutorialNumber).name}: ${parts.join(', ')}`;
}

/* ------------------------------------------------------------------ */
/* Template edits (Req 29) reach the students already in the group     */
/* ------------------------------------------------------------------ */

// Same courses with the same sections -> same key, whatever the order.
const timetableKey = (items) => items
  .map((i) => `${i.course?._id || i.course}:${sectionIdsOf([i]).join(',')}`)
  .sort()
  .join('|');

/**
 * Gives each schedule the items of its tutorial in `group`, without the courses its student already passed. Only
 * schedules whose timetable changes are written: seats move, revision + 1 and a group_template_updated activity entry.
 * Returns the changed schedules.
 */
async function followTemplate(group, schedules, staff, session) {
  const passed = await passedOutsideTerm(schedules.map((s) => s.student), group.term._id || group.term, session);
  const itemsOf = new Map(schedules.map((s) => [
    String(s._id), itemsWithout(toScheduleItems(group, s.standardTutorial, staff._id), passed.get(String(s.student))),
  ]));
  const changed = schedules.filter((s) => timetableKey(s.items) !== timetableKey(itemsOf.get(String(s._id))));
  if (!changed.length) return [];

  const deltas = new Map();
  changed.forEach((s) => addSeatDeltas(deltas, sectionIdsOf(s.items), sectionIdsOf(itemsOf.get(String(s._id)))));
  await adjustSeats(deltas, session);
  // Students with the same new timetable are written together.
  const batches = new Map();
  changed.forEach((s) => {
    const items = itemsOf.get(String(s._id));
    const key = timetableKey(items);
    if (!batches.has(key)) batches.set(key, { items, ids: [] });
    batches.get(key).ids.push(s._id);
  });
  // eslint-disable-next-line no-restricted-syntax
  for (const { items, ids } of batches.values()) {
    // eslint-disable-next-line no-await-in-loop
    await Schedule.updateMany({ _id: { $in: ids } }, { $set: { items }, $inc: { revision: 1 } }, { session });
  }

  const actor = personSnapshot(staff);
  const students = await Student.find({ _id: { $in: changed.map((s) => s.student) } })
    .select('fullName').session(session).lean();
  const nameOf = new Map(students.map((s) => [String(s._id), s.fullName]));
  const now = new Date();
  await ScheduleActivity.insertMany(changed.map((s) => ({
    student: s.student,
    studentId: s.studentId,
    studentName: nameOf.get(String(s.student)),
    schedule: s._id,
    term: s.term,
    scheduleRevision: (s.revision || 1) + 1,
    action: E.SCHEDULE_ACTIVITY_ACTIONS.GROUP_TEMPLATE_UPDATED,
    actor,
    details: { group: groupRef(group, s.standardTutorial) },
    at: now,
  })), { session });
  return changed;
}

/**
 * After a student's results changed: their group schedules of the terms that have not ended lose the courses they now
 * passed, and get back a course whose result was corrected to failed (409 when its sections are full).
 * Runs inside the caller's transaction. Returns the ids of the students whose schedule changed.
 */
export async function refreshPassedCourses(studentIds, staff, session) {
  const terms = await AcademicTerm.find({ termEnd: { $gt: new Date() } }).distinct('_id').session(session);
  const schedules = await Schedule.find({
    student: { $in: studentIds }, term: { $in: terms }, kind: E.SCHEDULE_KINDS.STANDARD, standardGroup: { $ne: null },
  }).select('student studentId term items revision standardGroup standardTutorial').session(session).lean();
  const changed = [];
  // eslint-disable-next-line no-restricted-syntax
  for (const id of new Set(schedules.map((s) => String(s.standardGroup)))) {
    // eslint-disable-next-line no-await-in-loop
    const group = await ScheduleGroup.findById(id)
      .populate({ path: 'entries.course', select: 'code creditHours', options: { session } }).session(session);
    // eslint-disable-next-line no-await-in-loop
    if (group) changed.push(...await followTemplate(group, schedules.filter((s) => String(s.standardGroup) === id), staff, session));
  }
  return new Set(changed.map((s) => String(s.student)));
}

/**
 * Makes every student in the group follow its current timetable for their own tutorial. Runs inside
 * the caller's transaction; `group.entries.course` must be populated (credit hours). Seats move only
 * for sections that changed, and a full section throws 409 so the caller's transaction undoes everything.
 * A tutorial that still has students cannot disappear from the template (409).
 * Each updated schedule gets revision + 1 and a group_template_updated activity entry.
 * Returns how many students were updated.
 */
export async function syncGroupSchedules(group, staff, session) {
  const schedules = await Schedule.find({ standardGroup: group._id, kind: E.SCHEDULE_KINDS.STANDARD })
    .select('student studentId term items revision standardTutorial').session(session).lean();
  const tutorials = new Set(group.entries.map((e) => e.tutorialNumber ?? null));
  const orphaned = [...new Set(schedules.map((s) => s.standardTutorial ?? null))].filter((n) => !tutorials.has(n));
  if (orphaned.length) {
    throw httpError(409, `Students are still in ${orphaned.map((n) => (n ? `tutorial ${n}` : 'the old timetable')).join(', ')}, `
      + 'which this template would no longer have. Move them to another tutorial first');
  }
  const changed = await followTemplate(group, schedules, staff, session);
  return changed.length;
}

/**
 * Req 29 for a published template: saves the edited group and updates its students' schedules
 * and seats in one transaction. If a new tutorial or lab is too small for the group, nothing is saved (409).
 * Returns how many students were updated.
 */
export async function saveTemplateAndSyncSchedules(group, staff) {
  await group.populate({ path: 'entries.course', select: 'code name creditHours' });
  let updated = 0;
  // connection.transaction() (not session.withTransaction) resets the document if MongoDB retries.
  await mongoose.connection.transaction(async (session) => {
    await group.save({ session });
    updated = await syncGroupSchedules(group, staff, session);
  });
  return updated;
}

/* ------------------------------------------------------------------ */
/* Reading                                                             */
/* ------------------------------------------------------------------ */

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The students currently in the group, sorted by student ID. */
export async function groupStudents(group) {
  const schedules = await Schedule.find({ standardGroup: group._id, kind: E.SCHEDULE_KINDS.STANDARD })
    .select('student standardTutorial revision processedAt credit.selectedHours')
    .populate('student', 'studentId fullName email major currentSemester accountStatus')
    .lean();
  return schedules
    .filter((s) => s.student)
    .map((s) => ({
      id: String(s.student._id),
      studentId: s.student.studentId,
      fullName: s.student.fullName,
      email: s.student.email,
      major: s.student.major,
      semester: s.student.currentSemester,
      accountStatus: s.student.accountStatus,
      tutorialNumber: s.standardTutorial ?? null,
      creditHours: s.credit?.selectedHours ?? 0,
      scheduleRevision: s.revision,
      assignedAt: s.processedAt,
    }))
    .sort((a, b) => (a.tutorialNumber ?? 0) - (b.tutorialNumber ?? 0) || a.studentId.localeCompare(b.studentId));
}

/**
 * Normal students who could be placed in this group: same major and semester, active and enrolled.
 * Each shows its current group in the group's term (null = not assigned yet), whether it is already
 * in this group, whether an open swap request stops it from being moved, and which of the template's courses
 * they already passed (passedCourses: left out of their schedule).
 * search: matches the start of the student ID, or part of the name or GUC email.
 * Returns { students, truncated }: truncated = more than 200 matched, so narrow the search.
 */
export async function groupCandidates(group, search) {
  const termId = group.term._id || group.term;
  const filter = {
    studentType: E.STUDENT_TYPES.NORMAL,
    major: group.major,
    currentSemester: group.semester,
    accountStatus: E.ACCOUNT_STATUS.ACTIVE,
    enrollmentStatus: E.ENROLLMENT_STATUS.ACTIVE,
  };
  const text = String(search ?? '').trim();
  if (text) {
    const part = new RegExp(escapeRegex(text), 'i');
    filter.$or = [{ studentId: new RegExp(`^${escapeRegex(text)}`) }, { fullName: part }, { email: part }];
  }
  // One extra row tells whether the list was cut off (then the UI should ask for a search).
  const found = await Student.find(filter)
    .select('studentId fullName email')
    .sort({ studentId: 1 })
    .limit(MAX_CANDIDATES + 1)
    .lean();
  const truncated = found.length > MAX_CANDIDATES;
  const students = found.slice(0, MAX_CANDIDATES);

  const ids = students.map((s) => s._id);
  const [schedules, openSwaps, passed] = await Promise.all([
    Schedule.find({ student: { $in: ids }, term: termId, kind: E.SCHEDULE_KINDS.STANDARD })
      .select('student standardGroup standardTutorial')
      .populate('standardGroup', 'major semester groupNumber')
      .lean(),
    openSwapsOf(ids, termId),
    passedOutsideTerm(ids, termId),
  ]);
  const courseCodes = new Map(group.entries.map((e) => [String(e.course?._id || e.course), e.courseCode]));
  const scheduleOf = new Map(schedules.map((s) => [String(s.student), s]));
  const swapping = new Set(openSwaps.map((s) => String(s.requester)));

  return {
    truncated,
    students: students.map((s) => {
      const schedule = scheduleOf.get(String(s._id));
      const current = schedule?.standardGroup || null;
      return {
        id: String(s._id),
        studentId: s.studentId,
        fullName: s.fullName,
        email: s.email,
        currentGroup: groupRef(current, schedule?.standardTutorial),
        inThisGroup: Boolean(current) && String(current._id) === String(group._id),
        hasOpenSwapRequest: swapping.has(String(s._id)),
        passedCourses: [...courseCodes].filter(([id]) => passed.get(String(s._id)).has(id)).map(([, code]) => code),
      };
    }),
  };
}
