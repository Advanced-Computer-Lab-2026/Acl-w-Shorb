// Req 28: Coordinator creates and publishes standard schedule templates for normal students.
// Req 29: Coordinator updates them.
// Req 30: Coordinator assigns or reassigns normal students to one of a template's tutorials.
// A template is one study group (e.g. CS 5 Group 1); its tutorials and lectures come from the slots
// the Administrator tagged with that group. All rules live in services/scheduleGroupService.js;
// assigning students lives in services/scheduleAssignmentService.js.
import * as E from '../constants/index.js';
import { ScheduleGroup } from '../models/index.js';
import httpError from '../utils/httpError.js';
import { assertTermNotEnded, resolveTerm } from '../services/termService.js';
import {
  readCohort, readGroupNumber, readLabel, readLecturePicks, readTutorialNumber, cohortName, templateLabel,
  assertSameCohort, assertGroupNumberFree, assertGroupHasSlots, loadGroupParts, editLecturePicks,
  buildEntries, validateEntries, assertNoBlockingIssues, assertPublishable,
  loadTemplate, checkStoredTemplate, templateView, getBuilderData, previewTemplate,
} from '../services/scheduleGroupService.js';
import {
  readStudentIds, assertGroupAssignable, checkStudents, assignStudentsToGroup, assignmentSummary, groupRef,
  saveTemplateAndSyncSchedules, groupStudents, groupCandidates,
} from '../services/scheduleAssignmentService.js';

// GET /api/schedule-groups/builder?major=CS&semester=5&term=<id>
// The automatic course list and the study groups that have tagged slots (term defaults to the current one).
export async function getBuilder(req, res) {
  const term = await resolveTerm(req.query.term);
  const { major, semester } = readCohort(req.query);
  res.json(await getBuilderData(term, major, semester));
}

// POST /api/schedule-groups/preview  { term?, major, semester, groupNumber, lectures?, templateId? }
// Req 28/29: the timetable of every tutorial of the group and its issues, before saving.
// templateId: the template being edited, so its own slots are not reported as taken.
export async function previewGroup(req, res) {
  const body = req.body ?? {};
  let term;
  let excludeGroupId = null;
  let editing = null; // the template being edited, whose own lecture picks the preview starts from (Req 29)
  let { major, semester, groupNumber } = body;
  if (body.templateId) {
    const group = await loadTemplate(body.templateId);
    editing = group;
    ({ term } = group);
    ({ major, semester, groupNumber } = group);
    excludeGroupId = group._id;
  } else {
    term = await resolveTerm(body.term);
    ({ major, semester } = readCohort(body));
    groupNumber = readGroupNumber(groupNumber, 'Study group');
  }
  const parts = await loadGroupParts(term._id, major, semester, groupNumber);
  assertGroupHasSlots(parts);
  const picks = readLecturePicks(body.lectures);
  res.json(await previewTemplate(parts, editing ? editLecturePicks(editing, parts, picks) : picks, { excludeGroupId }));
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
    .select('major semester groupNumber label status publishedAt courseSignature tutorialNumbers entries.courseCode updatedAt')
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
      tutorialNumbers: g.tutorialNumbers || [],
      courseCodes: [...new Set(g.entries.map((e) => e.courseCode))],
      updatedAt: g.updatedAt,
    })),
  });
}

// GET /api/schedule-groups/:id — includes what is still missing or wrong (validation).
export async function getGroup(req, res) {
  const group = await loadTemplate(req.params.id);
  res.json(templateView(group, await checkStoredTemplate(group)));
}

// GET /api/schedule-groups/:id/builder — Req 29 "edit template" page: the builder data for the
// template's cohort (its own group is not shown as taken) plus the template under `template`.
export async function getGroupBuilder(req, res) {
  const group = await loadTemplate(req.params.id);
  const [builder, validation] = await Promise.all([
    getBuilderData(group.term, group.major, group.semester, { excludeGroupId: group._id }),
    checkStoredTemplate(group),
  ]);
  res.json({ ...builder, template: templateView(group, validation) });
}

// PATCH /api/schedule-groups/:id  (Coordinator) — Req 29. Body: { label?, lectures? }.
// Saving rebuilds the group's tutorials from the slots tagged with it now (so a tutorial the
// Administrator added is included), keeping the chosen lectures. The term, major, semester and group
// cannot change. A draft may stay incomplete; a published template must stay complete and clash-free,
// and its students' schedules and seats change with it in one transaction (studentsUpdated).
export async function updateGroup(req, res) {
  const body = req.body ?? {};
  const group = await loadTemplate(req.params.id);
  assertTermNotEnded(group.term);
  assertSameCohort(group, body);
  if ([body.label, body.lectures].every((v) => v === undefined)) throw httpError(400, 'Nothing to update');

  const { major, semester, groupNumber } = group;
  if (body.label !== undefined) group.label = readLabel(body.label, templateLabel(major, semester, groupNumber));

  let validation;
  let rebuilt = false;
  if (body.lectures !== undefined) {
    const parts = await loadGroupParts(group.term._id, major, semester, groupNumber);
    assertGroupHasSlots(parts);
    const entries = buildEntries(parts, editLecturePicks(group, parts, readLecturePicks(body.lectures)));
    validation = await validateEntries({ parts, entries, excludeGroupId: group._id });
    if (group.status === E.PUBLICATION_STATUS.PUBLISHED) assertPublishable(validation);
    else assertNoBlockingIssues(validation);
    group.entries = entries;
    rebuilt = true;
  } else {
    // Only the label changed: report the stored timetable's state without blocking the edit.
    validation = await checkStoredTemplate(group);
  }

  group.updatedBy = req.user._id;
  // Students are only ever in published groups (Req 30), so only those need their schedules updated.
  let studentsUpdated = 0;
  if (rebuilt && group.status === E.PUBLICATION_STATUS.PUBLISHED) {
    studentsUpdated = await saveTemplateAndSyncSchedules(group, req.user);
  } else {
    await group.save();
  }
  res.json({ ...templateView(await loadTemplate(group._id), validation), studentsUpdated });
}

// POST /api/schedule-groups  (Coordinator) — creates a DRAFT template for one study group.
// Body: { term?, major, semester, groupNumber, label?, lectures? }
// The courses come from the term's published offerings, the tutorials and lectures from the slots
// tagged with the group. lectures = { courseId: lectureId } only when a group has several lectures.
export async function createGroup(req, res) {
  const body = req.body ?? {};
  const term = await resolveTerm(body.term);
  assertTermNotEnded(term);
  const { major, semester } = readCohort(body);
  const groupNumber = readGroupNumber(body.groupNumber, 'Study group');

  const parts = await loadGroupParts(term._id, major, semester, groupNumber);
  if (!parts.templateCourses.length) {
    throw httpError(400, `There are no published course offerings for ${cohortName(major, semester)} in ${term.name}`);
  }
  assertGroupHasSlots(parts);
  await assertGroupNumberFree(term._id, major, semester, groupNumber);

  const entries = buildEntries(parts, readLecturePicks(body.lectures));
  const validation = await validateEntries({ parts, entries });
  assertNoBlockingIssues(validation);

  const created = await ScheduleGroup.create({
    term: term._id,
    major,
    semester,
    groupNumber,
    label: readLabel(body.label, templateLabel(major, semester, groupNumber)),
    entries,
    status: E.PUBLICATION_STATUS.DRAFT,
    createdBy: req.user._id,
    updatedBy: req.user._id,
  }).catch((err) => {
    // Two coordinators created the same group at once: the unique index wins.
    if (err.code === 11000) throw httpError(409, `${cohortName(major, semester, groupNumber)} already has a template in this term`);
    throw err;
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

// POST /api/schedule-groups/:id/students  (Coordinator) — Req 30.
// Body: { studentIds: ['62-1101', ...], tutorialNumber: 3 } (GUC student IDs). Students without a
// group are assigned; students in another group or tutorial of the same major and semester are
// reassigned. All or nothing. Each student's processed schedule is that tutorial's timetable.
export async function assignStudents(req, res) {
  const group = await loadTemplate(req.params.id);
  await assertGroupAssignable(group);
  const tutorialNumber = readTutorialNumber(group, req.body?.tutorialNumber);
  const students = await checkStudents(group, tutorialNumber, readStudentIds(req.body?.studentIds));
  const results = await assignStudentsToGroup(group, tutorialNumber, students, req.user);
  res.json({
    message: assignmentSummary(group, tutorialNumber, results),
    group: { ...groupRef(group, tutorialNumber), label: group.label },
    students: results,
  });
}

// GET /api/schedule-groups/:id/students — Req 30: the students currently in this group, with their tutorial.
export async function listGroupStudents(req, res) {
  const group = await loadTemplate(req.params.id);
  res.json({
    group: { ...groupRef(group), label: group.label, status: group.status },
    students: await groupStudents(group),
  });
}

// GET /api/schedule-groups/:id/candidates?search=  — Req 30: normal students of the same major and
// semester who can be assigned, each with their current group and tutorial (null = not assigned yet).
export async function listGroupCandidates(req, res) {
  const group = await loadTemplate(req.params.id);
  const { students, truncated } = await groupCandidates(group, req.query.search);
  res.json({
    group: { ...groupRef(group), label: group.label, status: group.status },
    students,
    truncated, // true = more than 200 matched; ask the user to search
  });
}
