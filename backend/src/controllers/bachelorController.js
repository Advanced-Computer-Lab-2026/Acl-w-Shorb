// Sprint 3 bachelor topic selection (Bachleor.md). B1 cycles, B2 topic catalogue. Logic lives in the services.
import {
  bachelorOptions, createCycle, deleteCycle, getCycle, listCycles, publishCycle, updateCycle,
} from '../services/bachelorCycleService.js';
import {
  createTopic, deleteTopic, exportTopics, getTopic, listTopics, restoreTopic, updateTopic, withdrawTopic,
} from '../services/bachelorTopicService.js';
import {
  exportStudentTopics, getStudentTopic, listStudentTopics, studentCycle,
} from '../services/bachelorStudentService.js';
import { XLSX_TYPE } from '../services/bachelorExport.js';
import { importTopics, templateWorkbook } from '../services/bachelorImport.js';
import {
  decideProposal, editProposal, getProposal, listProposals, myProposals, proposalOptions, revokeProposal, submitProposal, withdrawProposal,
} from '../services/bachelorProposalService.js';
import { myRanking, saveRanking } from '../services/bachelorRankingService.js';
import {
  changeAssignment, exportResults, listResults, myAssignment, previewCycle, releaseCycle, studentBachelorOverview,
} from '../services/bachelorReleaseService.js';

// Exposing Content-Disposition lets the page (another origin) read the file name, so the download keeps it.
const sendXlsx = (res, { buffer, fileName }) => res.type(XLSX_TYPE)
  .set({ 'Content-Disposition': `attachment; filename="${fileName}"`, 'Access-Control-Expose-Headers': 'Content-Disposition' })
  .send(buffer);

// GET /api/bachelor/options
export async function getOptions(req, res) {
  res.json(await bachelorOptions());
}

// GET /api/bachelor/cycles
export async function getCycles(req, res) {
  res.json({ cycles: await listCycles() });
}

// POST /api/bachelor/cycles  { termId?, opensAt, proposalDeadline, rankingDeadline, releaseAt, rankCount?, maxStudentsPerSupervisor? }
export async function postCycle(req, res) {
  const cycle = await createCycle(req.user, req.body);
  res.status(201).json({ message: `The ${cycle.term.name} bachelor cycle was created as a draft. Add topics, then publish it.`, cycle });
}

// GET /api/bachelor/cycles/:id
export async function getCycleById(req, res) {
  res.json({ cycle: await getCycle(req.params.id) });
}

// PATCH /api/bachelor/cycles/:id  (fields to change)
export async function patchCycle(req, res) {
  const cycle = await updateCycle(req.user, req.params.id, req.body);
  res.json({ message: `The ${cycle.term.name} cycle was saved.`, cycle });
}

// POST /api/bachelor/cycles/:id/publish
export async function postPublishCycle(req, res) {
  const cycle = await publishCycle(req.user, req.params.id);
  res.json({ message: `The ${cycle.term.name} cycle is published. Students can see it from its opening date.`, cycle });
}

// DELETE /api/bachelor/cycles/:id
export async function removeCycle(req, res) {
  const result = await deleteCycle(req.params.id);
  res.json({ message: `The ${result.termName} draft cycle was deleted.`, ...result });
}

// GET /api/bachelor/cycles/:id/topics?search=&status=&major=&supervisor=&type=&location=&source=&sort=
export async function getCycleTopics(req, res) {
  res.json(await listTopics(req.params.id, req.query));
}

// POST /api/bachelor/cycles/:id/topics  { title, description, majors, supervisorId, coSupervisorId?, capacity?, type, location?, partner?, skills?, recommendedCourseIds?, status? }
export async function postTopic(req, res) {
  const topic = await createTopic(req.user, req.params.id, req.body);
  let message = `"${topic.title}" was saved as a draft.`;
  if (topic.status === 'open') {
    message = topic.cycle.stage === 'draft'
      ? `"${topic.title}" is open. Students will see it once the cycle is published.`
      : `"${topic.title}" was published.`;
  }
  res.status(201).json({ message, topic });
}

// GET /api/bachelor/topics/:id
export async function getTopicById(req, res) {
  res.json({ topic: await getTopic(req.params.id) });
}

// PATCH /api/bachelor/topics/:id  (fields to change)
export async function patchTopic(req, res) {
  const topic = await updateTopic(req.user, req.params.id, req.body);
  res.json({ message: `"${topic.title}" was saved.`, topic });
}

// POST /api/bachelor/topics/:id/withdraw  { note? }
export async function postWithdrawTopic(req, res) {
  const { topic, removedFromRankings } = await withdrawTopic(req.user, req.params.id, req.body);
  const ranked = removedFromRankings
    ? ` It was removed from ${removedFromRankings} student ranking${removedFromRankings === 1 ? '' : 's'}.`
    : '';
  res.json({ message: `"${topic.title}" was withdrawn.${ranked}`, topic, removedFromRankings });
}

// POST /api/bachelor/topics/:id/restore
export async function postRestoreTopic(req, res) {
  const topic = await restoreTopic(req.user, req.params.id);
  res.json({ message: `"${topic.title}" was restored as a draft. Publish it to show it to students again.`, topic });
}

// DELETE /api/bachelor/topics/:id
export async function removeTopic(req, res) {
  const result = await deleteTopic(req.params.id);
  res.json({ message: `"${result.title}" was deleted.`, ...result });
}

// GET /api/bachelor/cycles/:id/topics/export?search=&status=&major=&... (B4, staff)
export async function getCycleTopicsExport(req, res) {
  sendXlsx(res, await exportTopics(req.params.id, req.query));
}

// GET /api/bachelor/student/cycle (B1, B4: the student's cycle and eligibility)
export async function getStudentCycle(req, res) {
  res.json(await studentCycle(req.user));
}

// GET /api/bachelor/student/topics?search=&type=&location=&supervisor=&sort=
export async function getStudentTopics(req, res) {
  res.json(await listStudentTopics(req.user, req.query));
}

// GET /api/bachelor/student/topics/export (same filters)
export async function getStudentTopicsExport(req, res) {
  sendXlsx(res, await exportStudentTopics(req.user, req.query));
}

// GET /api/bachelor/student/topics/:id
export async function getStudentTopicById(req, res) {
  res.json(await getStudentTopic(req.user, req.params.id));
}

/* ---- B5 proposals ---- */

// GET /api/bachelor/student/proposal-options
export async function getProposalOptions(req, res) {
  res.json(await proposalOptions(req.user));
}

// GET /api/bachelor/student/proposals
export async function getMyProposals(req, res) {
  res.json(await myProposals(req.user));
}

// POST /api/bachelor/student/proposals  { title, description, supervisorId, coSupervisorId?, type, location?, partner?, skills?, motivation }
export async function postProposal(req, res) {
  const proposal = await submitProposal(req.user, req.body);
  res.status(201).json({ message: `Your proposal "${proposal.title}" was sent to the Coordinator.`, proposal });
}

// PATCH /api/bachelor/student/proposals/:id  (fields to change; pending only, before the proposal deadline)
export async function patchMyProposal(req, res) {
  const proposal = await editProposal(req.user, req.params.id, req.body);
  res.json({ message: 'Your proposal was saved.', proposal });
}

// POST /api/bachelor/student/proposals/:id/withdraw
export async function postWithdrawMyProposal(req, res) {
  const proposal = await withdrawProposal(req.user, req.params.id);
  res.json({ message: `Your proposal "${proposal.title}" was withdrawn. You can submit another one before the deadline.`, proposal });
}

// GET /api/bachelor/cycles/:id/proposals?status=&major=&search=
export async function getCycleProposals(req, res) {
  res.json(await listProposals(req.params.id, req.query));
}

// GET /api/bachelor/proposals/:id
export async function getProposalById(req, res) {
  res.json({ proposal: await getProposal(req.params.id) });
}

// PATCH /api/bachelor/proposals/:id/decision  { decision: 'accepted' | 'rejected', note, title?, description? }
export async function patchProposalDecision(req, res) {
  const proposal = await decideProposal(req.user, req.params.id, req.body);
  const accepted = proposal.status === 'accepted';
  res.json({
    message: accepted
      ? `Accepted. "${proposal.title}" is now a topic reserved for ${proposal.student.fullName}.`
      : `Rejected. ${proposal.student.fullName} was told why and can still rank topics.`,
    proposal,
  });
}

// POST /api/bachelor/proposals/:id/revoke  { note }
export async function postRevokeProposal(req, res) {
  const proposal = await revokeProposal(req.user, req.params.id, req.body);
  res.json({ message: `Revoked. The reserved topic was withdrawn and ${proposal.student.fullName} was notified.`, proposal });
}

/* ---- B6 ranking ---- */

// GET /api/bachelor/student/ranking
export async function getMyRanking(req, res) {
  res.json(await myRanking(req.user));
}

// PUT /api/bachelor/student/ranking  { topicIds: [first, ...] }
export async function putMyRanking(req, res) {
  const ranking = await saveRanking(req.user, req.body);
  const n = ranking.ranked.length;
  let message = 'Your ranking was cleared.';
  if (n) message = ranking.complete ? `Your ranking of ${n} topics was saved.` : `Saved ${n} of ${ranking.required} topics. Your ranking is incomplete: add ${ranking.required - n} more before the deadline.`;
  res.json({ message, ranking });
}

/* ---- B7 assignment and release ---- */

// GET /api/bachelor/cycles/:id/preview
export async function getPreview(req, res) {
  res.json(await previewCycle(req.params.id));
}

// POST /api/bachelor/cycles/:id/release  ("Release now")
export async function postRelease(req, res) {
  const stats = await releaseCycle(req.params.id, req.user);
  res.json({
    message: `Released. ${stats.assigned} of ${stats.students} students got a topic${stats.unassigned ? `; ${stats.unassigned} still need one` : ''}. Students have been notified.`,
    stats,
  });
}

// GET /api/bachelor/cycles/:id/results?search=&major=&match=&supervisor=&flag=
export async function getResults(req, res) {
  res.json(await listResults(req.params.id, req.query));
}

// GET /api/bachelor/cycles/:id/results/export
export async function getResultsExport(req, res) {
  sendXlsx(res, await exportResults(req.params.id));
}

// PUT /api/bachelor/cycles/:id/assignments/:studentId  { topicId | null, reason }
export async function putAssignment(req, res) {
  const results = await changeAssignment(req.user, req.params.id, req.params.studentId, req.body);
  const row = results.rows.find((r) => String(r.student.id) === String(req.params.studentId));
  res.json({
    message: row?.topic ? `${row.student.fullName} now has "${row.topic.title}". They were notified.` : `${row?.student.fullName || 'The student'} no longer has a topic. They were notified.`,
    results,
  });
}

// GET /api/bachelor/student/assignment
export async function getMyAssignment(req, res) {
  res.json(await myAssignment(req.user));
}

// GET /api/bachelor/students/:id  (Advisor for advising students, Coordinator)
export async function getStudentOverview(req, res) {
  res.json(await studentBachelorOverview(req.user, req.params.id));
}

/* ---- B3 Excel import ---- */

// GET /api/bachelor/topics/import-template
export async function getImportTemplate(req, res) {
  sendXlsx(res, await templateWorkbook());
}

// POST /api/bachelor/cycles/:id/topics/import?status=draft|open  (body: the .xlsx file)
export async function postImportTopics(req, res) {
  const result = await importTopics(req.user, req.params.id, req.body, { status: req.query.status || undefined });
  res.status(201).json({
    message: `${result.created} ${result.created === 1 ? 'topic was' : 'topics were'} imported ${result.status === 'open' ? 'and published to students' : 'as drafts'}.`,
    ...result,
  });
}
