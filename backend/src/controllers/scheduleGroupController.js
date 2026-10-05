// Req 28: Coordinator creates and publishes standard schedule templates for normal students.
// Req 29: Coordinator updates them.
// Req 30: Coordinator assigns or reassigns normal students to them.
// All rules live in services/scheduleGroupService.js so Req 29 (update) and Req 30 (assign) reuse them;
// assigning students lives in services/scheduleAssignmentService.js.
import * as E from '../constants/index.js';
import { ScheduleGroup } from '../models/index.js';
import httpError from '../utils/httpError.js';
import { assertTermNotEnded, resolveTerm } from '../services/termService.js';
import {
  readCohort, readGroupNumber, readLabel, cohortName, templateLabel, assertSameCohort,
  getTemplateCourses, nextGroupNumber, assertGroupNumberFree,
  buildEntries, validateEntries, assertNoBlockingIssues, assertPublishable,
  loadTemplate, checkStoredTemplate, templateView, getBuilderData,
} from '../services/scheduleGroupService.js';
import {
  readStudentIds, assertGroupAssignable, checkStudents, assignStudentsToGroup, assignmentSummary, groupRef,
  saveTemplateAndSyncSchedules, groupStudents, groupCandidates,
} from '../services/scheduleAssignmentService.js';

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

// GET /api/schedule-groups/:id/builder — Req 29 "edit template" page: the same course and section
// lists as /builder (this template's own tutorials and labs are not shown as taken), plus the
// template's current choices and validation under `template`.
export async function getGroupBuilder(req, res) {
  const group = await loadTemplate(req.params.id);
  const [builder, validation] = await Promise.all([
    getBuilderData(group.term, group.major, group.semester, { excludeGroupId: group._id }),
    checkStoredTemplate(group),
  ]);
  // The next free number is for new templates; here the template keeps its own (template.groupNumber).
  const { suggestedGroupNumber, ...editData } = builder; // eslint-disable-line no-unused-vars
  res.json({ ...editData, template: templateView(group, validation) });
}

// PATCH /api/schedule-groups/:id  (Coordinator) — Req 29. Send only what changes.
// Body: { groupNumber?, label?, entries? }. entries has the same shape as in create and replaces
// the whole timetable. The term, major and semester cannot change.
// A draft may stay incomplete; a published template must stay complete and clash-free, and its
// students' schedules and seats change with it in one transaction (studentsUpdated in the response).
export async function updateGroup(req, res) {
  const body = req.body ?? {};
  const group = await loadTemplate(req.params.id);
  assertTermNotEnded(group.term);
  assertSameCohort(group, body);
  if ([body.groupNumber, body.label, body.entries].every((v) => v === undefined)) {
    throw httpError(400, 'Nothing to update');
  }

  const { major, semester } = group;
  const termId = group.term._id;
  const hadAutoLabel = group.label === templateLabel(major, semester, group.groupNumber);

  if (body.groupNumber !== undefined) {
    const groupNumber = readGroupNumber(body.groupNumber);
    if (groupNumber !== group.groupNumber) {
      await assertGroupNumberFree(termId, major, semester, groupNumber, group._id);
      group.groupNumber = groupNumber;
    }
  }
  // An empty label, or an automatic one when the number changes, becomes the automatic label.
  if (body.label !== undefined) {
    group.label = readLabel(body.label, templateLabel(major, semester, group.groupNumber));
  } else if (hadAutoLabel) {
    group.label = templateLabel(major, semester, group.groupNumber);
  }

  let validation;
  if (body.entries !== undefined) {
    const templateCourses = await getTemplateCourses(termId, major, semester);
    if (!templateCourses.length) {
      throw httpError(400, `There are no published course offerings for ${cohortName(major, semester)} in ${group.term.name}`);
    }
    const entries = buildEntries(templateCourses, body.entries);
    validation = await validateEntries({
      termId, templateCourses, entries, excludeGroupId: group._id,
    });
    if (group.status === E.PUBLICATION_STATUS.PUBLISHED) assertPublishable(validation);
    else assertNoBlockingIssues(validation);
    group.entries = entries;
  } else {
    // Only the number or label changed: report the stored timetable's state without blocking the edit.
    validation = await checkStoredTemplate(group);
  }

  group.updatedBy = req.user._id;
  // Students are only ever in published groups (Req 30), so only those need their schedules updated.
  let studentsUpdated = 0;
  if (body.entries !== undefined && group.status === E.PUBLICATION_STATUS.PUBLISHED) {
    studentsUpdated = await saveTemplateAndSyncSchedules(group, req.user);
  } else {
    await group.save();
  }
  res.json({ ...templateView(await loadTemplate(group._id), validation), studentsUpdated });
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
    label: readLabel(body.label, templateLabel(major, semester, groupNumber)),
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

// POST /api/schedule-groups/:id/students  (Coordinator) — Req 30.
// Body: { studentIds: ['62-1101', ...] } (GUC student IDs). Students without a group are assigned,
// students in another group of the same major and semester are reassigned. All or nothing.
// Each student's processed schedule is created from this group's published template.
export async function assignStudents(req, res) {
  const group = await loadTemplate(req.params.id);
  await assertGroupAssignable(group);
  const students = await checkStudents(group, readStudentIds(req.body?.studentIds));
  const results = await assignStudentsToGroup(group, students, req.user);
  res.json({
    message: assignmentSummary(group, results),
    group: { ...groupRef(group), label: group.label },
    students: results,
  });
}

// GET /api/schedule-groups/:id/students — Req 30: the students currently in this group.
export async function listGroupStudents(req, res) {
  const group = await loadTemplate(req.params.id);
  res.json({
    group: { ...groupRef(group), label: group.label, status: group.status },
    students: await groupStudents(group),
  });
}

// GET /api/schedule-groups/:id/candidates?search=  — Req 30: normal students of the same major and
// semester who can be assigned, each with their current group (null = not assigned yet).
export async function listGroupCandidates(req, res) {
  const group = await loadTemplate(req.params.id);
  const { students, truncated } = await groupCandidates(group, req.query.search);
  res.json({
    group: { ...groupRef(group), label: group.label, status: group.status },
    students,
    truncated, // true = more than 200 matched; ask the user to search
  });
}
