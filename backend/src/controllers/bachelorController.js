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
