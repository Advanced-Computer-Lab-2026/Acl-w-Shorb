// Reqs 36, 38 — reads for whole-schedule swap requests (normal students).
// The Req 37 (complete) / Req 39 (withdraw) commit reuses expireStaleRequests(),
// getCurrentTerm() and loadProcessedStandardSchedule() below, and must follow the
// transaction recipe documented in models/SwapRequest.js.
//
// TODO (when 37/39 land): send NOTIFICATION_TYPES.SWAP_COMPLETED / SWAP_EXPIRED where
//   those actions happen and recompute Student.workflow — workflowService does not exist
//   on main yet. No notifications or workflow updates in this commit.
import * as E from '../constants/index.js';
import { AcademicTerm, Schedule, SwapRequest } from '../models/index.js';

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
  const result = await SwapRequest.updateMany(
    { ...filter, status: E.SWAP_STATUS.OPEN, expiresAt: { $lte: now } },
    {
      $set: { status: E.SWAP_STATUS.EXPIRED, expiredAt: now },
      $push: { history: { from: E.SWAP_STATUS.OPEN, to: E.SWAP_STATUS.EXPIRED, at: now } },
    },
  );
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

/** ScheduleGroup -> display fields. A deleted / unpopulated group becomes null. */
function groupView(group) {
  if (!group) return null;
  return {
    _id: group._id,
    groupNumber: group.groupNumber,
    label: group.label ?? null,
    major: group.major,
    semester: group.semester,
  };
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
        creditHours: item.creditHours,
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

  const candidates = await SwapRequest.find({
    term: term._id,
    status: E.SWAP_STATUS.OPEN,
    expiresAt: { $gt: new Date() },
    courseSignature: mine.courseSignature,
    desiredGroups: mine.standardGroup,
    requester: { $ne: viewerId },
  })
    // requester / requesterStudentId are deliberately NOT selected.
    .select('requesterSchedule currentGroup desiredGroups expiresAt createdAt')
    .populate({ path: 'currentGroup', select: GROUP_VIEW })
    .populate({ path: 'desiredGroups', select: GROUP_VIEW })
    .sort({ createdAt: -1 });

  if (!candidates.length) return [];

  // Revalidate the requester's side: still processed, same term, same subjects —
  // the schedule may have changed since the request was filed.
  const schedules = await Schedule.find({
    _id: { $in: candidates.map((r) => r.requesterSchedule) },
    term: term._id,
    state: E.SCHEDULE_STATES.PROCESSED,
    courseSignature: mine.courseSignature,
  })
    .select('items.course items.courseCode items.creditHours items.sections items.state')
    .populate({ path: 'items.course', select: 'code name creditHours' })
    .populate({
      path: 'items.sections.lecture items.sections.tutorial items.sections.lab',
      select: 'type groupNumber label meetings',
    });

  const byId = new Map(schedules.map((s) => [String(s._id), s]));

  return candidates.flatMap((r) => {
    const schedule = byId.get(String(r.requesterSchedule));
    if (!schedule) return []; // schedule no longer processed / signature drifted
    return [{
      requestId: r._id,
      expiresAt: r.expiresAt,
      currentGroup: groupView(r.currentGroup),
      desiredGroups: (r.desiredGroups || []).map(groupView).filter(Boolean),
      schedule: weeklyScheduleView(schedule),
    }];
  });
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

  const requests = await SwapRequest.find(filter)
    .select('requester status currentGroup desiredGroups completedWithGroup expiresAt createdAt completedAt')
    .populate({ path: 'currentGroup', select: GROUP_VIEW })
    .populate({ path: 'desiredGroups', select: GROUP_VIEW })
    .populate({ path: 'completedWithGroup', select: GROUP_VIEW })
    .sort({ createdAt: -1 });

  return requests.map((r) => {
    const iAmSubmitter = String(r.requester) === String(viewerId);
    const iAmCompleter = r.status === E.SWAP_STATUS.COMPLETED && !iAmSubmitter;
    return {
      requestId: r._id,
      role: iAmSubmitter ? 'submitter' : 'completer',
      status: r.status,
      expiresAt: r.expiresAt,
      createdAt: r.createdAt,
      completedAt: r.completedAt ?? null,
      currentGroup: groupView(r.currentGroup),
      desiredGroups: (r.desiredGroups || []).map(groupView).filter(Boolean),
      // Req 37 stores completedWithGroup as the completer's group BEFORE the swap:
      // completer moves out of completedWithGroup into the requester's currentGroup.
      previousGroup: iAmCompleter ? groupView(r.completedWithGroup) : null,
      newGroup: iAmCompleter ? groupView(r.currentGroup) : null,
    };
  });
}
