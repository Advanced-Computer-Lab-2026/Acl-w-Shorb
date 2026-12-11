// Reqs 35, 36, 38, 39 — submit, listings plus withdraw for whole-schedule swap requests (normal students).
// The Req 37 (complete) commit reuses expireStaleRequests(), getCurrentTerm(),
// loadProcessedStandardSchedule() and myRequestSummary() below, and must follow the
// transaction recipe documented in models/SwapRequest.js.
//
// Req 6: completing, withdrawing and expiring a request re-derive the students' workflow status
//   (WorkflowService.recomputeForTerm). Completion also notifies both swap participants.
import mongoose from 'mongoose';
import { notify } from './notificationService.js';
import * as E from '../constants/index.js';
import {
  AcademicTerm, CourseAttempt, Schedule, ScheduleGroup, Student, SwapRequest,
} from '../models/index.js';
import httpError from '../utils/httpError.js';
import { WorkflowService } from './workflowService.js';

// Display fields only: a ScheduleGroup carries no student identity.
const GROUP_VIEW = 'groupNumber label major semester';

/**
 * Lazy expiry: persists every `open` request whose expiresAt has passed as `expired`.
 * Run before ANY read or write touches a request, so statuses stay truthful.
 * `filter` narrows the scan, e.g. { term } or { requester }.
 * Returns how many requests were expired.
 */
export async function expireStaleRequests(filter = {}) {
  const now = new Date();
  const staleFilter = { ...filter, status: E.SWAP_STATUS.OPEN, expiresAt: { $lte: now } };
  const stale = await SwapRequest.find(staleFilter).select('requester term').lean();
  if (!stale.length) return 0;
  const result = await SwapRequest.updateMany(
    { ...staleFilter, _id: { $in: stale.map((r) => r._id) } },
    {
      $set: { status: E.SWAP_STATUS.EXPIRED, expiredAt: now },
      $push: { history: { from: E.SWAP_STATUS.OPEN, to: E.SWAP_STATUS.EXPIRED, at: now } },
    },
  );
  // Req 6: the requesters' status becomes Swap Expired (one term at a time).
  const byTerm = new Map();
  stale.forEach((r) => byTerm.set(String(r.term), [...(byTerm.get(String(r.term)) || []), r.requester]));
  await Promise.all([...byTerm].map(([termId, ids]) => WorkflowService.recomputeForTerm(ids, termId)));
  return result.modifiedCount;
}

/** The term flagged `isCurrent`, or null when none has been set. */
export async function getCurrentTerm() {
  return AcademicTerm.findOne({ isCurrent: true });
}

/**
 * A student's processed standard Schedule for the current term (or a given term).
 * Returns null when no term exists, the term has no schedule for the student, or the
 * schedule is not processed yet — callers treat all three as "nothing to show".
 */
export async function loadProcessedStandardSchedule(studentId, termId = null) {
  const term = termId ?? (await getCurrentTerm())?._id;
  if (!term) return null;
  return Schedule.findOne({
    student: studentId,
    term,
    kind: E.SCHEDULE_KINDS.STANDARD,
    state: E.SCHEDULE_STATES.PROCESSED,
  });
}

/**
 * Why a student's schedule cannot be swapped at all, or null. A swap exchanges whole schedules of the same courses, so
 * a student whose schedule leaves out a course of their group (they already passed it, e.g. in summer) cannot swap.
 */
export async function swapBlockedReason(studentId, termId = null) {
  const schedule = await loadProcessedStandardSchedule(studentId, termId);
  if (!schedule?.standardGroup) return null;
  const group = await ScheduleGroup.findById(schedule.standardGroup).select('courseSignature entries.courseCode').lean();
  if (!group || group.courseSignature === schedule.courseSignature) return null;
  const taken = new Set(schedule.items.map((item) => item.courseCode));
  const missing = [...new Set(group.entries.map((entry) => entry.courseCode))].filter((code) => !taken.has(code));
  const passed = await CourseAttempt.find({ student: studentId, courseCode: { $in: missing }, result: E.ATTEMPT_RESULTS.PASSED })
    .select('courseCode season').sort({ courseCode: 1 }).lean();
  if (!passed.length) return "Your courses no longer match your group's, so your schedule can't be swapped.";
  const codes = [...new Set(passed.map((attempt) => attempt.courseCode))].join(' and ');
  const when = passed.every((attempt) => attempt.season === E.SEASONS.SUMMER) ? ' in summer' : '';
  return `You passed ${codes}${when}, so your schedule no longer matches your group's and can't be swapped.`;
}

/**
 * ScheduleGroup (+ tutorial) -> display fields. A deleted / unpopulated group becomes null.
 * Swaps are between tutorials (Req 34-37): tutorialNumber is null only for requests made before
 * templates had tutorials.
 */
function groupView(group, tutorialNumber = null) {
  if (!group) return null;
  return {
    _id: group._id,
    groupNumber: group.groupNumber,
    tutorialNumber: tutorialNumber ?? null,
    label: group.label ?? null,
    major: group.major,
    semester: group.semester,
  };
}

/** The desired destinations of a request: desiredTutorials[i] is in desiredGroups[i]. */
function desiredViews(r) {
  const tutorials = r.desiredTutorials || [];
  return (r.desiredGroups || []).map((g, i) => groupView(g, tutorials[i])).filter(Boolean);
}

/** Does the request ask for this group + tutorial? Old requests (no tutorials) ask for whole groups. */
export function wantsPlace(r, groupId, tutorialNumber) {
  const groups = (r.desiredGroups || []).map((g) => String(g?._id ?? g));
  if (!r.desiredTutorials?.length) return groups.includes(String(groupId));
  return groups.some((g, i) => g === String(groupId) && r.desiredTutorials[i] === tutorialNumber);
}

export function findOpenRequestsForTerm(studentId, termId, session = null) {
  return SwapRequest.find({ requester: studentId, term: termId, status: E.SWAP_STATUS.OPEN, expiresAt: { $gt: new Date() } })
    .select('desiredGroups desiredTutorials').session(session).lean();
}

/**
 * One Section -> identity-free slot view. `meetings` are plain subdocs, so the
 * startTime / endTime virtuals are available on the document instance.
 */
function sectionView(section) {
  if (!section?.type) return null; // unpopulated ObjectId or missing section
  return {
    sectionId: section._id,
    type: section.type,
    groupNumber: section.groupNumber,
    label: section.label ?? null,
    meetings: (section.meetings || []).map((m) => ({
      day: m.day,
      startTime: m.startTime,
      endTime: m.endTime,
      room: m.room,
    })),
  };
}

/**
 * The requester's complete weekly schedule, built only from fields that were
 * explicitly selected — Schedule.student / studentId / createdBy never enter the JSON.
 */
function weeklyScheduleView(schedule) {
  return {
    items: (schedule.items || [])
      .filter((item) => item.state !== E.SCHEDULE_ITEM_STATES.REVOKED)
      .map((item) => ({
        courseCode: item.courseCode,
        courseName: item.course?.name ?? null,
        creditHours: item.creditHours ?? item.course?.creditHours,
        sections: {
          lecture: sectionView(item.sections?.lecture),
          tutorial: sectionView(item.sections?.tutorial),
          lab: sectionView(item.sections?.lab),
        },
      })),
  };
}

/**
 * Req 36 — open swap requests the viewer is eligible to complete, anonymously.
 * Visibility: same term, identical courseSignature, my group in their desiredGroups,
 * not my own request, and BOTH schedules still processed. The requester's identity
 * (name / email / studentId / user id) must never reach the response.
 */
export async function listEligibleRequests(viewerId) {
  const term = await getCurrentTerm();
  if (!term) return [];

  await expireStaleRequests({ term: term._id });

  const mine = await loadProcessedStandardSchedule(viewerId, term._id);
  if (!mine || !mine.standardGroup) return [];
  const myGroup = await ScheduleGroup.findById(mine.standardGroup).select('major semester').lean();
  const myTutorial = mine.standardTutorial ?? null;

  const found = await SwapRequest.find({
    term: term._id,
    status: E.SWAP_STATUS.OPEN,
    expiresAt: { $gt: new Date() },
    courseSignature: mine.courseSignature,
    desiredGroups: mine.standardGroup,
    requester: { $ne: viewerId },
  })
    // requester / requesterStudentId are deliberately NOT selected.
    .select('requesterSchedule currentGroup currentTutorial desiredGroups desiredTutorials expiresAt createdAt')
    .populate({ path: 'currentGroup', select: GROUP_VIEW })
    .populate({ path: 'desiredGroups', select: GROUP_VIEW })
    .sort({ createdAt: -1 });

  // My exact tutorial must be wanted, and both students must be in the same major + semester.
  const candidates = found.filter((r) => wantsPlace(r, mine.standardGroup, myTutorial)
    && r.currentGroup?.major === myGroup?.major && r.currentGroup?.semester === myGroup?.semester);
  if (!candidates.length) return [];

  // Revalidate the requester's side: still processed, same term, same subjects —
  // the schedule may have changed since the request was filed.
  const schedules = await Schedule.find({
    _id: { $in: candidates.map((r) => r.requesterSchedule) },
    term: term._id,
    state: E.SCHEDULE_STATES.PROCESSED,
    courseSignature: mine.courseSignature,
  })
    .select('standardGroup standardTutorial items.course items.courseCode items.creditHours items.sections items.state')
    .populate({ path: 'items.course', select: 'code name creditHours' })
    .populate({
      path: 'items.sections.lecture items.sections.tutorial items.sections.lab',
      select: 'type groupNumber label meetings',
    });

  const byId = new Map(schedules.map((s) => [String(s._id), s]));

  return candidates.flatMap((r) => {
    const schedule = byId.get(String(r.requesterSchedule));
    if (!schedule || String(schedule.standardGroup) !== String(r.currentGroup?._id)
      || (schedule.standardTutorial ?? null) !== (r.currentTutorial ?? null)) return [];
    return [{
      requestId: r._id,
      expiresAt: r.expiresAt,
      currentGroup: groupView(r.currentGroup, r.currentTutorial),
      desiredGroups: desiredViews(r),
      schedule: weeklyScheduleView(schedule),
    }];
  });
}

/**
 * One of MY requests as a JSON summary (Req 38 / 39). `viewerId` decides my role;
 * the other student's identity is never part of the shape.
 */
function myRequestSummary(r, viewerId) {
  const iAmSubmitter = String(r.requester) === String(viewerId);
  const iAmCompleter = r.status === E.SWAP_STATUS.COMPLETED && !iAmSubmitter;
  return {
    requestId: r._id,
    role: iAmSubmitter ? 'submitter' : 'completer',
    status: r.status,
    expiresAt: r.expiresAt,
    createdAt: r.createdAt,
    completedAt: r.completedAt ?? null,
    currentGroup: groupView(r.currentGroup, r.currentTutorial),
    desiredGroups: desiredViews(r),
    // Req 37 stores completedWithGroup (+ tutorial) as the completer's place BEFORE the swap:
    // completer moves out of completedWithGroup into the requester's currentGroup.
    previousGroup: iAmCompleter ? groupView(r.completedWithGroup, r.completedWithTutorial) : null,
    newGroup: iAmCompleter ? groupView(r.currentGroup, r.currentTutorial) : null,
  };
}

const placeKey = (groupId, tutorialNumber) => `${groupId}:${tutorialNumber ?? ''}`;

/**
 * Validates the body of POST /swap-requests: { desiredGroups: [{ groupId, tutorialNumber }] }.
 * Returns de-duplicated { groupId, tutorialNumber } pairs, or throws 400.
 */
function parseDesiredPlaces(input) {
  if (!Array.isArray(input) || input.length === 0) {
    throw httpError(400, 'Select at least one desired group.');
  }
  const seen = new Set();
  const places = [];
  input.forEach((entry) => {
    const groupId = entry?.groupId;
    const tutorialNumber = entry?.tutorialNumber ?? null;
    if (!mongoose.isValidObjectId(groupId)) throw httpError(400, 'Invalid group id.');
    if (tutorialNumber !== null && !(Number.isInteger(tutorialNumber) && tutorialNumber >= 1)) {
      throw httpError(400, 'Invalid tutorial number.');
    }
    const key = placeKey(groupId, tutorialNumber);
    if (seen.has(key)) return;
    seen.add(key);
    places.push({ groupId: String(groupId), tutorialNumber });
  });
  return places;
}

/**
 * Req 35 — submit a whole-schedule swap request for the current term.
 * The current group, tutorial, term and course signature come from the student's processed
 * standard schedule, never from the request body. Desired places must be published tutorials of
 * the same term, major, semester and course set (the same list Req 34 shows), excluding the
 * student's own place.
 */
export async function createMyRequest(studentId, body) {
  const places = parseDesiredPlaces(body?.desiredGroups);

  const term = await getCurrentTerm();
  if (!term) throw httpError(409, 'There is no current academic term.');
  const now = new Date();
  if (!term.isBeforeSwapDeadline(now)) throw httpError(409, 'The swap deadline has passed.');

  const schedule = await loadProcessedStandardSchedule(studentId, term._id);
  if (!schedule || !schedule.standardGroup) {
    throw httpError(409, 'You need a processed standard schedule to request a swap.');
  }
  const blocked = await swapBlockedReason(studentId, term._id);
  if (blocked) throw httpError(409, blocked);

  await expireStaleRequests({ requester: studentId, term: term._id });

  const myGroup = await ScheduleGroup.findById(schedule.standardGroup).select('major semester').lean();
  if (!myGroup) throw httpError(409, 'Your study group could not be found.');
  const myTutorial = schedule.standardTutorial ?? null;

  const candidates = await ScheduleGroup.find({
    term: term._id,
    status: E.PUBLICATION_STATUS.PUBLISHED,
    courseSignature: schedule.courseSignature,
    major: myGroup.major,
    semester: myGroup.semester,
  }).select('tutorialNumbers').lean();

  const eligible = new Set();
  candidates.forEach((group) => {
    const tutorials = group.tutorialNumbers?.length ? group.tutorialNumbers : [null];
    tutorials.forEach((n) => {
      const isMine = String(group._id) === String(schedule.standardGroup) && (myTutorial === null || n === myTutorial);
      if (!isMine) eligible.add(placeKey(group._id, n));
    });
  });
  if (places.some((p) => !eligible.has(placeKey(p.groupId, p.tutorialNumber)))) {
    throw httpError(400, 'One or more selected groups are not eligible for your schedule.');
  }

  const student = await Student.findById(studentId).select('studentId').lean();
  const hasTutorials = places.some((p) => p.tutorialNumber !== null);

  let request;
  await mongoose.connection.transaction(async (session) => {
    // Take a write lock on the schedule so creation and swap completion cannot
    // leave an open request pointing to the student's former group.
    const locked = await Schedule.updateOne({
      _id: schedule._id,
      revision: schedule.revision,
      state: E.SCHEDULE_STATES.PROCESSED,
      standardGroup: schedule.standardGroup,
      standardTutorial: myTutorial,
      courseSignature: schedule.courseSignature,
    }, { $inc: { __v: 1 } }, { session, timestamps: false });
    if (locked.matchedCount !== 1) {
      throw httpError(409, 'Your schedule changed. Reload the page before requesting a swap.');
    }
    const openRequests = await findOpenRequestsForTerm(studentId, term._id, session);
    for (const place of places) {
      const duplicates = openRequests.filter((open) => wantsPlace(open, place.groupId, place.tutorialNumber));
      if (duplicates.length) {
        throw httpError(409, 'You already have an open swap request for this destination.', {
          openRequestIds: duplicates.map((open) => open._id),
        });
      }
    }
    [request] = await SwapRequest.create([{
      term: term._id,
      requester: studentId,
      requesterStudentId: student?.studentId,
      requesterSchedule: schedule._id,
      currentGroup: schedule.standardGroup,
      currentTutorial: myTutorial,
      desiredGroups: places.map((p) => p.groupId),
      ...(hasTutorials ? { desiredTutorials: places.map((p) => p.tutorialNumber) } : {}),
      courseSignature: schedule.courseSignature,
      expiresAt: term.swapClosesAt, // = term.swapDeadline unless DEV_DEADLINES_OPEN keeps swaps open
      history: [{ to: E.SWAP_STATUS.OPEN, at: now }],
    }], { session });
    await notify(E.NOTIFICATION_TYPES.SWAP_OPENED, {
      studentId, entity: { kind: 'SwapRequest', id: request._id },
      message: 'Your group-based swap request is open. You will be notified when a swap is completed.',
    }, { session });
    await WorkflowService.recomputeForTerm([studentId], term._id, session);
  });

  await request.populate([
    { path: 'currentGroup', select: GROUP_VIEW },
    { path: 'desiredGroups', select: GROUP_VIEW },
  ]);
  return myRequestSummary(request, studentId);
}

/**
 * Req 38 — my own requests (as submitter) and the ones I completed (as completer),
 * optionally filtered by ?status=. Never reveals the other student: requester is read
 * only to decide my role and is not serialised.
 */
export async function listMyRequests(viewerId, status = null) {
  await expireStaleRequests({ requester: viewerId });

  const filter = { $or: [{ requester: viewerId }, { completedBy: viewerId }] };
  if (status) filter.status = status;
  const includeTimetables = status === E.SWAP_STATUS.OPEN;
  const destinations = includeTimetables ? {
    path: 'desiredGroups',
    select: `${GROUP_VIEW} entries status`,
    populate: [
      { path: 'entries.course', select: 'name creditHours' },
      { path: 'entries.sections.lecture entries.sections.tutorial entries.sections.lab', select: 'type groupNumber label meetings' },
    ],
  } : { path: 'desiredGroups', select: GROUP_VIEW };

  const requests = await SwapRequest.find(filter)
    .select('requester status currentGroup currentTutorial desiredGroups desiredTutorials completedWithGroup completedWithTutorial expiresAt createdAt completedAt')
    .populate({ path: 'currentGroup', select: GROUP_VIEW })
    .populate(destinations)
    .populate({ path: 'completedWithGroup', select: GROUP_VIEW })
    .sort({ createdAt: -1 });

  return requests.map((request) => {
    const summary = myRequestSummary(request, viewerId);
    if (!includeTimetables) return summary;

    return {
      ...summary,
      desiredGroups: request.desiredGroups.flatMap((group, index) => {
        const destination = groupView(group, request.desiredTutorials?.[index]);
        if (!destination) return [];
        const items = group.status === E.PUBLICATION_STATUS.PUBLISHED
          ? group.entries.filter((entry) => (entry.tutorialNumber ?? null) === destination.tutorialNumber) : [];
        return [{ ...destination, schedule: weeklyScheduleView({ items }) }];
      }),
    };
  });
}

/**
 * Req 39 — withdraw (cancel) one of MY open requests before anyone completes it.
 * Lazy expiry runs first, so a stale request is truthfully reported as expired.
 * The atomic findOneAndUpdate is the only write: it matches open + not past expiry
 * + mine, so concurrent withdraw/complete races resolve to exactly one winner.
 * Throws 404 (never reveals other students' requests) or 409 (already decided).
 */
export async function withdrawMyRequest(viewerId, requestId) {
  await expireStaleRequests({ _id: requestId });

  const now = new Date();
  const updated = await SwapRequest.findOneAndUpdate(
    { _id: requestId, requester: viewerId, status: E.SWAP_STATUS.OPEN, expiresAt: { $gt: now } },
    { $set: { status: E.SWAP_STATUS.WITHDRAWN, withdrawnAt: now } },
    { returnDocument: 'after' },
  )
    .populate({ path: 'currentGroup', select: GROUP_VIEW })
    .populate({ path: 'desiredGroups', select: GROUP_VIEW });
  if (updated) {
    await WorkflowService.recomputeForTerm([viewerId], updated.term); // Req 6: Swap Withdrawn
    return myRequestSummary(updated, viewerId);
  }

  const existing = await SwapRequest.findById(requestId);
  // Not found OR not mine: identical 404 so probing cannot reveal that it exists.
  if (!existing || String(existing.requester) !== String(viewerId)) {
    throw httpError(404, 'Swap request not found.');
  }
  if (existing.status === E.SWAP_STATUS.COMPLETED) {
    throw httpError(409, 'This swap request has already been completed.');
  }
  if (existing.status === E.SWAP_STATUS.WITHDRAWN) {
    throw httpError(409, 'This swap request has already been withdrawn.');
  }
  if (existing.status === E.SWAP_STATUS.EXPIRED) {
    throw httpError(409, 'This swap request has expired.');
  }
  if (existing.status === E.SWAP_STATUS.REVOKED) {
    throw httpError(409, 'This swap request was revoked after a swap completed.');
  }
  // Still open but the atomic match failed (expiry raced between the two reads).
  throw httpError(409, 'This swap request is no longer open.');
}

/**
 * Req 37 — complete another normal student's open whole-schedule swap.
 * Every validation and mutation is part of one transaction so only the first
 * valid completion can exchange the schedules.
 */
export async function completeMyRequest(viewerId, requestId) {
  const session = await mongoose.startSession();
  let result;

  try {
    await session.withTransaction(async () => {
      const now = new Date();
      const request = await SwapRequest.findById(requestId, null, { session })
        .populate({ path: 'currentGroup', select: GROUP_VIEW, options: { session } });

      if (!request) throw httpError(404, 'Swap request not found.');
      if (String(request.requester) === String(viewerId)) {
        throw httpError(409, 'You cannot complete your own swap request.');
      }
      if (request.status !== E.SWAP_STATUS.OPEN) {
        throw httpError(409, 'This swap request is no longer open.');
      }
      if (request.expiresAt <= now) {
        throw httpError(409, 'This swap request has expired.');
      }

      const term = await AcademicTerm.findById(request.term, null, { session });
      if (!term || !term.isBeforeSwapDeadline(now)) {
        throw httpError(409, 'The swap deadline has passed.');
      }

      const completerSchedule = await Schedule.findOne(
        {
          student: viewerId,
          term: request.term,
          kind: E.SCHEDULE_KINDS.STANDARD,
          state: E.SCHEDULE_STATES.PROCESSED,
        },
        null,
        { session },
      )
        .populate({ path: 'items.course', select: 'name', options: { session } })
        .populate({
          path: 'items.sections.lecture items.sections.tutorial items.sections.lab',
          select: 'type groupNumber label meetings',
          options: { session },
        });
      if (!completerSchedule) {
        throw httpError(409, 'Your processed standard schedule was not found.');
      }
      const completerTutorial = completerSchedule.standardTutorial ?? null;
      if (!wantsPlace(request, completerSchedule.standardGroup, completerTutorial)) {
        throw httpError(409, request.desiredTutorials?.length
          ? 'Your tutorial is not one of the requested tutorials.'
          : 'Your standard group is not one of the requested groups.');
      }
      // Swaps stay inside one major + semester: a CS student never swaps with a DMET student.
      const completerGroup = await ScheduleGroup.findById(completerSchedule.standardGroup, 'major semester', { session }).lean();
      if (completerGroup?.major !== request.currentGroup?.major || completerGroup?.semester !== request.currentGroup?.semester) {
        throw httpError(409, 'Swaps are only possible between students of the same major and semester.');
      }

      const requesterSchedule = await Schedule.findOne(
        {
          _id: request.requesterSchedule,
          student: request.requester,
          term: request.term,
          kind: E.SCHEDULE_KINDS.STANDARD,
          state: E.SCHEDULE_STATES.PROCESSED,
        },
        null,
        { session },
      )
        .populate({ path: 'items.course', select: 'name', options: { session } })
        .populate({
          path: 'items.sections.lecture items.sections.tutorial items.sections.lab',
          select: 'type groupNumber label meetings',
          options: { session },
        });
      if (!requesterSchedule) {
        throw httpError(409, "The requester's processed standard schedule was not found.");
      }
      const requesterTutorial = requesterSchedule.standardTutorial ?? null;
      if (requesterTutorial !== (request.currentTutorial ?? null)) {
        throw httpError(409, "The requester's assigned tutorial has changed.");
      }
      if (
        requesterSchedule.courseSignature !== completerSchedule.courseSignature
        || requesterSchedule.courseSignature !== request.courseSignature
      ) {
        throw httpError(409, 'The schedules no longer have matching subjects.');
      }
      const completerItems = completerSchedule.toObject({ depopulate: true }).items;
      const requesterItems = requesterSchedule.toObject({ depopulate: true }).items;

      const claimed = await SwapRequest.findOneAndUpdate(
        { _id: requestId, status: E.SWAP_STATUS.OPEN, expiresAt: { $gt: now } },
        {
          $set: {
            status: E.SWAP_STATUS.COMPLETED,
            completedBy: viewerId,
            completedAt: now,
            completedBySchedule: completerSchedule._id,
            completedWithGroup: completerSchedule.standardGroup,
            ...(completerTutorial != null ? { completedWithTutorial: completerTutorial } : {}),
          },
        },
        { session, returnDocument: 'after' },
      );
      if (!claimed) throw httpError(409, 'This swap request is no longer open.');

      const completerFilter = {
        _id: completerSchedule._id,
        revision: completerSchedule.revision,
        state: E.SCHEDULE_STATES.PROCESSED,
        courseSignature: completerSchedule.courseSignature,
        standardGroup: completerSchedule.standardGroup,
        standardTutorial: completerTutorial,
      };
      const requesterFilter = {
        _id: requesterSchedule._id,
        revision: requesterSchedule.revision,
        state: E.SCHEDULE_STATES.PROCESSED,
        courseSignature: requesterSchedule.courseSignature,
        standardGroup: request.currentGroup._id ?? request.currentGroup,
        standardTutorial: requesterTutorial,
      };

      // One student leaves and one student joins each section, so seat counts do not change.
      const completerUpdate = await Schedule.updateOne(
        completerFilter,
        { $set: { standardGroup: request.currentGroup._id ?? request.currentGroup, standardTutorial: requesterTutorial, items: requesterItems } },
        { session },
      );
      if (completerUpdate.modifiedCount !== 1) {
        throw httpError(409, 'A schedule changed while completing the swap.');
      }

      const requesterUpdate = await Schedule.updateOne(
        requesterFilter,
        { $set: { standardGroup: completerSchedule.standardGroup, standardTutorial: completerTutorial, items: completerItems } },
        { session },
      );
      if (requesterUpdate.modifiedCount !== 1) {
        throw httpError(409, 'A schedule changed while completing the swap.');
      }

      // Both students changed schedules. Close all requests based on the old assignments.
      await SwapRequest.updateMany(
        {
          term: request.term,
          requester: { $in: [viewerId, request.requester] },
          status: E.SWAP_STATUS.OPEN,
          expiresAt: { $gt: now },
        },
        {
          $set: { status: E.SWAP_STATUS.REVOKED, revokedAt: now },
          $push: { history: {
            from: E.SWAP_STATUS.OPEN, to: E.SWAP_STATUS.REVOKED, at: now,
            note: 'Revoked because a schedule swap completed.',
          } },
        },
        { session },
      );

      // Req 6: both students' status becomes Swap Completed, in the same transaction.
      for (const studentId of [viewerId, request.requester]) {
        await notify(E.NOTIFICATION_TYPES.SWAP_COMPLETED, {
          studentId, entity: { kind: 'SwapRequest', id: request._id },
          message: 'Your group-based schedule swap is complete. Your updated schedule is available in My Schedule.',
        }, { session });
      }
      await WorkflowService.recomputeForTerm([viewerId, request.requester], request.term, session);

      result = {
        requestId: claimed._id,
        status: claimed.status,
        completedAt: claimed.completedAt,
        newGroup: groupView(request.currentGroup, requesterTutorial),
        schedule: weeklyScheduleView(requesterSchedule),
      };
    });
  } finally {
    await session.endSession();
  }

  return result;
}
