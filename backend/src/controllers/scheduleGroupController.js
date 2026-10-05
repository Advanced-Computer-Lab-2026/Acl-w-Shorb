// Req 28: Coordinator creates and publishes standard schedule templates for normal students.
// All rules live in services/scheduleGroupService.js so Req 29 (update) and Req 30 (assign) reuse them.
import * as E from '../constants/index.js';
import { ScheduleGroup } from '../models/index.js';
import httpError from '../utils/httpError.js';
import { assertTermNotEnded, resolveTerm } from '../services/termService.js';
import {
  readCohort, readGroupNumber, cohortName, getTemplateCourses, nextGroupNumber, assertGroupNumberFree,
  buildEntries, validateEntries, assertNoBlockingIssues, assertPublishable,
  loadTemplate, checkStoredTemplate, templateView, getBuilderData,
} from '../services/scheduleGroupService.js';

// GET /api/schedule-groups/builder?major=CS&semester=5&term=<id>
// The automatic course list with every section to choose from (term defaults to the current one).
export async function getBuilder(req, res) {
  const term = await resolveTerm(req.query.term);
  const { major, semester } = readCohort(req.query);
  res.json(await getBuilderData(term, major, semester));
}

// GET /api/schedule-groups?term=&major=&semester=&status=
export async function listGroups(req, res) {
  const term = await resolveTerm(req.query.term);
  const filter = { term: term._id };
  if (req.query.major || req.query.semester) Object.assign(filter, readCohort(req.query));
  if (req.query.status) {
    if (!E.values(E.PUBLICATION_STATUS).includes(req.query.status)) {
      throw httpError(400, `Status must be one of: ${E.values(E.PUBLICATION_STATUS).join(', ')}`);
    }
    filter.status = req.query.status;
  }
  const groups = await ScheduleGroup.find(filter)
    .sort({ major: 1, semester: 1, groupNumber: 1 })
    .select('major semester groupNumber label status publishedAt courseSignature entries.courseCode updatedAt')
    .lean();
  res.json({
    term: { id: String(term._id), name: term.name },
    groups: groups.map((g) => ({
      id: String(g._id),
      major: g.major,
      semester: g.semester,
      groupNumber: g.groupNumber,
      label: g.label,
      status: g.status,
      publishedAt: g.publishedAt || null,
      courseCodes: g.entries.map((e) => e.courseCode),
      updatedAt: g.updatedAt,
    })),
  });
}

// GET /api/schedule-groups/:id — includes what is still missing or wrong (validation).
export async function getGroup(req, res) {
  const group = await loadTemplate(req.params.id);
  res.json(templateView(group, await checkStoredTemplate(group)));
}

// POST /api/schedule-groups  (Coordinator) — creates a DRAFT template.
// Body: { term?, major, semester, groupNumber?, label?, entries: [{ course, sections: { lecture, tutorial, lab } }] }
// Courses come from the term's published offerings; skipped courses stay empty in the draft.
export async function createGroup(req, res) {
  const body = req.body ?? {};
  const term = await resolveTerm(body.term);
  assertTermNotEnded(term);
  const { major, semester } = readCohort(body);

  const templateCourses = await getTemplateCourses(term._id, major, semester);
  if (!templateCourses.length) {
    throw httpError(400, `There are no published course offerings for ${cohortName(major, semester)} in ${term.name}`);
  }

  const groupNumber = body.groupNumber === undefined || body.groupNumber === ''
    ? await nextGroupNumber(term._id, major, semester)
    : readGroupNumber(body.groupNumber);
  await assertGroupNumberFree(term._id, major, semester, groupNumber);

  const entries = buildEntries(templateCourses, body.entries);
  const validation = await validateEntries({ termId: term._id, templateCourses, entries });
  assertNoBlockingIssues(validation);

  const created = await ScheduleGroup.create({
    term: term._id,
    major,
    semester,
    groupNumber,
    label: String(body.label ?? '').trim() || `${major} ${semester} - Group ${groupNumber}`,
    entries,
    status: E.PUBLICATION_STATUS.DRAFT,
    createdBy: req.user._id,
    updatedBy: req.user._id,
  });

  const group = await loadTemplate(created._id);
  res.status(201).json(templateView(group, validation));
}

// POST /api/schedule-groups/:id/publish  (Coordinator) — only complete, clash-free templates.
export async function publishGroup(req, res) {
  const group = await loadTemplate(req.params.id);
  if (group.status === E.PUBLICATION_STATUS.PUBLISHED) throw httpError(409, 'This template is already published');
  assertTermNotEnded(group.term);

  const validation = await checkStoredTemplate(group);
  assertPublishable(validation);

  group.status = E.PUBLICATION_STATUS.PUBLISHED;
  group.publishedAt = new Date();
  group.updatedBy = req.user._id;
  await group.save();
  res.json(templateView(group, validation));
}
