/**
 * Sprint 3 B7 (Bachleor.md): who gets which bachelor topic. Pure: no database, no clock, so the same inputs always
 * give the same result (bachelorAssignment.test.js). The release (bachelorReleaseService) loads the inputs and
 * stores the result; the preview shows it without storing anything.
 *
 *   1. Proposals first: a student with an accepted proposal gets their reserved topic.
 *   2. Priority for everyone else: GPA ascending (lower is better on the GUC scale), then more passed credit
 *      hours, then the lower student ID; students with no GPA go last.
 *   3. Ranked pass: in that order, the highest-ranked topic with a free seat, in the student's major, whose
 *      supervisor is under the cycle's limit.
 *   4. No-preference pass: students still without a topic, those who ranked first, then those who never ranked,
 *      each in the same order, get the open topic of their major with the most free seats (ties: fewer first-choice
 *      picks, then the title).
 *   5. Anyone left stays unassigned (no seats left in their major): the Coordinator assigns them by hand.
 */
import * as E from '../constants/index.js';

const M = E.BACHELOR_MATCH_TYPES;
const id = (value) => String(value);

/** Priority order: GPA ascending (missing last), passed hours descending, student ID ascending. */
export function compareStudents(a, b) {
  const gpaA = a.gpa ?? Infinity;
  const gpaB = b.gpa ?? Infinity;
  if (gpaA !== gpaB) return gpaA - gpaB;
  const hoursA = a.passedHours ?? 0;
  const hoursB = b.passedHours ?? 0;
  if (hoursA !== hoursB) return hoursB - hoursA;
  return String(a.studentId).localeCompare(String(b.studentId));
}

/**
 * @param students   eligible students: [{ id, studentId, major, gpa, passedHours }]
 * @param topics     open topics: [{ id, title, majors, capacity, supervisor, source, reservedFor, firstChoiceCount }]
 * @param rankings   Map studentId(id) -> [topicId, ...] (first choice first)
 * @param proposals  accepted proposals: [{ student, topic }]
 * @param maxStudentsPerSupervisor  null = no limit
 * @returns { assignments: [{ student, topic, matchType, rankReceived, gpaUsed, passedHoursUsed, rankingSnapshot }], stats }
 *          topic null = unassigned
 */
export function assignTopics({ students, topics, rankings = new Map(), proposals = [], maxStudentsPerSupervisor = null }) {
  const topicById = new Map(topics.map((t) => [id(t.id), t]));
  const seats = new Map(topics.map((t) => [id(t.id), t.capacity]));
  const load = new Map();
  const underLimit = (t) => maxStudentsPerSupervisor == null || (load.get(id(t.supervisor)) || 0) < maxStudentsPerSupervisor;
  const take = (t) => {
    seats.set(id(t.id), seats.get(id(t.id)) - 1);
    load.set(id(t.supervisor), (load.get(id(t.supervisor)) || 0) + 1);
  };
  // Catalogue topics a student can be given in passes 3-4 (never someone's reserved proposal topic).
  const open = (t, student) => t && t.source !== E.BACHELOR_TOPIC_SOURCES.PROPOSAL && (t.majors || []).includes(student.major)
    && seats.get(id(t.id)) > 0 && underLimit(t);

  const result = new Map();
  const record = (student, topic, matchType, rankReceived = null) => {
    result.set(id(student.id), {
      student: student.id,
      topic: topic ? topic.id : null,
      matchType,
      rankReceived,
      gpaUsed: student.gpa ?? null,
      passedHoursUsed: student.passedHours ?? null,
      rankingSnapshot: (rankings.get(id(student.id)) || []).map((t) => t),
    });
  };

  // 1. Accepted proposals: the reserved topic, whatever the supervisor's load (acceptance already checked it).
  const reservedTopicOf = new Map(proposals.map((p) => [id(p.student), id(p.topic)]));
  students.forEach((s) => {
    const topic = topicById.get(reservedTopicOf.get(id(s.id)));
    if (topic && seats.get(id(topic.id)) > 0) {
      take(topic);
      record(s, topic, M.PROPOSAL);
    }
  });

  // 2-3. Ranked pass in priority order.
  const queue = students.filter((s) => !result.has(id(s.id))).sort(compareStudents);
  queue.forEach((s) => {
    const ranking = rankings.get(id(s.id)) || [];
    for (let i = 0; i < ranking.length; i += 1) {
      const topic = topicById.get(id(ranking[i]));
      if (open(topic, s)) {
        take(topic);
        record(s, topic, M.RANKED, i + 1);
        return;
      }
    }
  });

  // 4. No-preference pass: those who ranked first, then those who never did, each in priority order.
  const left = queue.filter((s) => !result.has(id(s.id)));
  const ranked = (s) => (rankings.get(id(s.id)) || []).length > 0;
  [...left.filter(ranked), ...left.filter((s) => !ranked(s))].forEach((s) => {
    const best = topics
      .filter((t) => open(t, s))
      .sort((a, b) => (seats.get(id(b.id)) - seats.get(id(a.id)))
        || ((a.firstChoiceCount || 0) - (b.firstChoiceCount || 0))
        || a.title.localeCompare(b.title))[0];
    if (best) {
      take(best);
      record(s, best, M.NO_PREFERENCE);
    } else {
      record(s, null, M.NO_PREFERENCE); // 5. unassigned
    }
  });

  const assignments = students.map((s) => result.get(id(s.id))).filter(Boolean);
  return { assignments, stats: assignmentStats(assignments, topics) };
}

/** Counts for the preview, the release summary and the results page. */
export function assignmentStats(assignments, topics = []) {
  const assigned = assignments.filter((a) => a.topic);
  const byTopic = new Map();
  assigned.forEach((a) => byTopic.set(id(a.topic), (byTopic.get(id(a.topic)) || 0) + 1));
  const supervisors = new Map();
  topics.forEach((t) => {
    const n = byTopic.get(id(t.id)) || 0;
    if (n) supervisors.set(id(t.supervisor), (supervisors.get(id(t.supervisor)) || 0) + n);
  });
  return {
    students: assignments.length,
    assigned: assigned.length,
    unassigned: assignments.length - assigned.length,
    proposal: assigned.filter((a) => a.matchType === M.PROPOSAL).length,
    firstChoice: assigned.filter((a) => a.matchType === M.RANKED && a.rankReceived === 1).length,
    topThree: assigned.filter((a) => a.matchType === M.RANKED && a.rankReceived <= 3).length,
    ranked: assigned.filter((a) => a.matchType === M.RANKED).length,
    noPreference: assigned.filter((a) => a.matchType === M.NO_PREFERENCE).length,
    manual: assigned.filter((a) => a.matchType === M.MANUAL).length,
    byTopic: Object.fromEntries(byTopic),
    bySupervisor: Object.fromEntries(supervisors),
  };
}

/**
 * How a student got their topic (B7 "After release"): in their words, or with `third: true` for staff
 * ("Their first choice.").
 */
export function matchText(assignment, { third = false } = {}) {
  const your = third ? 'Their' : 'Your';
  const you = third ? 'they' : 'you';
  if (!assignment?.topic) return third ? 'No topic yet: the Coordinator assigns one.' : 'No topic yet: the Coordinator will assign you one.';
  if (assignment.matchType === M.PROPOSAL) return `${your} accepted proposal.`;
  if (assignment.matchType === M.RANKED) return assignment.rankReceived === 1 ? `${your} first choice.` : `${your} choice number ${assignment.rankReceived}.`;
  if (assignment.matchType === M.MANUAL) return 'Assigned by the Coordinator.';
  return assignment.rankingSnapshot?.length
    ? `Assigned without a preference: the topics ${you} ranked were full.`
    : `Assigned without a preference: ${you} did not rank any topics.`;
}
