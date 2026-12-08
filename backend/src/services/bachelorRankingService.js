/**
 * Sprint 3 B6 (Bachleor.md): a student's ranking of up to N topics (N = the cycle's rankCount, or fewer when fewer
 * topics can be ranked). Saved whole on every save; partial lists are allowed and labelled incomplete. Editable from
 * the opening date until the ranking deadline; read-only afterwards. A student whose proposal was accepted doesn't
 * rank (their reserved topic is theirs). Scoped by req.user.
 */
import * as E from '../constants/index.js';
import { BachelorProposal, BachelorRanking, BachelorTopic } from '../models/index.js';
import httpError from '../utils/httpError.js';
import {
  rankableForStudent, rankingOpen, rankingProblems, requiredRankCount, studentTopicsVisible,
} from './bachelorRules.js';
import { TOPIC_LOCATION_LABELS, TOPIC_TYPE_LABELS } from './bachelorCycleService.js';
import { studentEligibility } from './bachelorEligibilityService.js';
import { currentCycleForStudents, studentCycleView } from './bachelorStudentService.js';

const topicSummary = (t) => ({
  id: t._id,
  title: t.title,
  supervisor: t.supervisor?.fullName || null,
  typeLabel: TOPIC_TYPE_LABELS[t.type] || t.type,
  locationLabel: TOPIC_LOCATION_LABELS[t.location] || t.location,
  partner: t.partner || '',
  capacity: t.capacity,
  skills: t.skills || [],
});

async function rankingContext(student) {
  const now = new Date();
  const cycle = await currentCycleForStudents(now);
  if (!cycle) throw httpError(404, 'No bachelor topics have been published yet.');
  const eligibility = await studentEligibility(student, cycle);
  if (!eligibility.eligible) throw httpError(403, eligibility.reason);
  const view = studentCycleView(cycle, now);
  if (!studentTopicsVisible(view.stage)) throw httpError(403, 'Ranking opens when the bachelor topics open.');
  const [topics, ranking, accepted] = await Promise.all([
    BachelorTopic.find({ cycle: cycle._id, status: E.BACHELOR_TOPIC_STATUS.OPEN, majors: student.major, source: E.BACHELOR_TOPIC_SOURCES.CATALOG })
      .populate('supervisor', 'fullName').collation({ locale: 'en', strength: 2 }).sort({ title: 1 }).lean(),
    BachelorRanking.findOne({ cycle: cycle._id, student: student._id }).lean(),
    BachelorProposal.findOne({ cycle: cycle._id, student: student._id, status: E.BACHELOR_PROPOSAL_STATUS.ACCEPTED }).select('title topic').lean(),
  ]);
  const rankable = topics.filter((t) => rankableForStudent(t, student));
  return { cycle, view, rankable, ranking, accepted };
}

function rankingView({ cycle, view, rankable, ranking, accepted }) {
  const byId = new Map(rankable.map((t) => [String(t._id), t]));
  // Only topics still rankable are shown (withdrawn ones are pulled from rankings when they change).
  const ranked = (ranking?.topics || []).map(String).filter((id) => byId.has(id)).map((id) => topicSummary(byId.get(id)));
  const required = requiredRankCount(cycle.rankCount, rankable.length);
  const editable = rankingOpen(view.stage) && !accepted;
  let readOnlyReason = null;
  if (accepted) readOnlyReason = `Your proposal "${accepted.title}" was accepted, so it is your reserved topic and you don't need to rank.`;
  else if (view.stage === E.BACHELOR_CYCLE_STAGES.RELEASED) readOnlyReason = 'Topics have been released, so rankings are closed. This is the ranking you submitted.';
  else if (!rankingOpen(view.stage)) readOnlyReason = 'The ranking deadline has passed, so your ranking can no longer change.';
  return {
    cycle: view,
    required,
    ranked,
    complete: required > 0 && ranked.length >= required,
    savedAt: ranking?.updatedAt ?? null,
    editable,
    readOnlyReason,
    acceptedProposal: accepted ? { title: accepted.title, topicId: accepted.topic } : null,
    available: rankable.map(topicSummary),
  };
}

/** GET /api/bachelor/student/ranking */
export async function myRanking(student) {
  return rankingView(await rankingContext(student));
}

/** PUT /api/bachelor/student/ranking  Body: { topicIds: [first, second, ...] } (an empty list clears it). */
export async function saveRanking(student, body = {}) {
  const ctx = await rankingContext(student);
  if (ctx.accepted) throw httpError(409, `Your proposal "${ctx.accepted.title}" was accepted, so you don't rank topics.`);
  if (ctx.view.stage === E.BACHELOR_CYCLE_STAGES.RELEASED) throw httpError(403, 'Topics have been released, so rankings are closed.');
  if (!rankingOpen(ctx.view.stage)) throw httpError(403, 'The ranking deadline has passed.');
  const topicIds = Array.isArray(body.topicIds) ? body.topicIds.map(String) : body.topicIds;
  const problems = rankingProblems(topicIds, { rankableIds: new Set(ctx.rankable.map((t) => String(t._id))), rankCount: ctx.cycle.rankCount });
  if (problems.length) throw httpError(400, problems.join(' '), problems);
  const save = () => BachelorRanking.findOneAndUpdate(
    { cycle: ctx.cycle._id, student: student._id },
    { $set: { topics: topicIds } },
    { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true },
  ).lean();
  let ranking;
  try {
    ranking = await save();
  } catch (error) {
    // Two first saves at once (two tabs): the second upsert hits the unique index; it is now an update.
    if (error?.code !== 11000) throw error;
    ranking = await save();
  }
  return rankingView({ ...ctx, ranking });
}
