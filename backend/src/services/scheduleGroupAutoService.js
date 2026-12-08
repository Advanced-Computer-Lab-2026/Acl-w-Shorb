/**
 * Coordinator auto-creation of standard schedule templates (ScheduleGroup) for normal students.
 * Reuses existing Req 28–30 rules in scheduleGroupService.js and the shared timetableSearch.js CSP solver.
 */
import * as E from '../constants/index.js';
import { ScheduleGroup, Section } from '../models/index.js';
import httpError from '../utils/httpError.js';
import { assertTermNotEnded, resolveTerm } from './termService.js';
import {
  assertGroupHasSlots, buildEntries, cohortName, editLecturePicks, loadGroupParts, loadTemplate,
  previewTemplate, readCohort, readGroupNumber, readLabel, readLecturePicks, templateLabel, validateEntries,
} from './scheduleGroupService.js';
import { computeGapStats, runTimetableSearch } from './timetableSearch.js';

const TEMPLATE_MAJORS = [E.MAJORS.CS, E.MAJORS.DMET];
const idOf = (value) => (value == null ? '' : String(value?._id ?? value));

/**
 * Pure solver: chooses the optimal clash-free lecture for every course in a study group
 * (resolving multi-lecture choices against all tutorials/labs of the group, minimizing campus
 * days and daily idle gaps). Single-lecture and pre-picked courses stay fixed.
 */
export function pickBestLecturesForGroup(parts, existingPicks = {}) {
  const fixedSections = (parts.sections || []).filter(
    (s) => s.studyGroup === parts.groupNumber && s.type !== E.COMPONENT_TYPES.LECTURE,
  );
  const initialPlacement = new Map();
  const variables = [];

  (parts.templateCourses || []).forEach(({ course }) => {
    if (!course?.requiredComponents?.includes(E.COMPONENT_TYPES.LECTURE)) return;
    const cid = idOf(course);
    const options = parts.lectures.get(cid) || [];
    if (!options.length) return;

    const existingId = existingPicks[cid] ? String(existingPicks[cid]) : null;
    const pinned = existingId ? options.find((s) => idOf(s) === existingId) : null;
    if (pinned) {
      initialPlacement.set(cid, pinned);
      fixedSections.push(pinned);
    } else if (options.length === 1) {
      initialPlacement.set(cid, options[0]);
      fixedSections.push(options[0]);
    } else {
      variables.push({
        key: cid,
        domain: [...options].sort((a, b) => (a.groupNumber - b.groupNumber) || idOf(a).localeCompare(idOf(b))),
        priority: 1,
        tieKey: course.code || cid,
      });
    }
  });

  // Pre-group fixed tutorial/lab meetings per tutorial number so we can score average gaps accurately.
  const tutorials = parts.tutorialNumbers?.length ? parts.tutorialNumbers : [null];
  const fixedMeetingsByTut = new Map(tutorials.map((n) => [n, []]));
  (parts.sections || []).forEach((s) => {
    if (s.studyGroup !== parts.groupNumber || s.type === E.COMPONENT_TYPES.LECTURE) return;
    if (fixedMeetingsByTut.has(s.groupNumber)) {
      fixedMeetingsByTut.get(s.groupNumber).push(...(s.meetings || []));
    }
  });

  const evaluatePlacement = (map) => {
    const lectureMeetings = [];
    map.forEach((sec) => { if (sec?.meetings) lectureMeetings.push(...sec.meetings); });
    let totalCampusDays = 0;
    let totalIdleMinutes = 0;
    tutorials.forEach((n) => {
      const stats = computeGapStats([...lectureMeetings, ...(fixedMeetingsByTut.get(n) || [])]);
      totalCampusDays += stats.campusDays;
      totalIdleMinutes += stats.totalIdleMinutes;
    });
    return {
      assignedCount: map.size,
      totalCampusDays,
      totalIdleMinutes,
      avgCampusDays: Number((totalCampusDays / tutorials.length).toFixed(1)),
      avgIdleMinutes: Math.round(totalIdleMinutes / tutorials.length),
    };
  };

  if (!variables.length) {
    const stats = evaluatePlacement(initialPlacement);
    return {
      lectures: Object.fromEntries([...initialPlacement.entries()].map(([cid, sec]) => [cid, idOf(sec)])),
      metrics: { avgCampusDays: stats.avgCampusDays, avgIdleMinutes: stats.avgIdleMinutes },
      complete: true,
    };
  }

  const solved = runTimetableSearch({
    variables,
    fixedSections,
    initialPlacement,
    allowPartial: true,
    maxAlternatives: 1,
    evaluatePlacement,
    compareCandidate: (a, b) => (
      (b.assignedCount - a.assignedCount)
      || (a.totalCampusDays - b.totalCampusDays)
      || (a.totalIdleMinutes - b.totalIdleMinutes)
      || a.sectionKey.localeCompare(b.sectionKey)
    ),
  });

  const best = solved.candidates[0];
  const placement = best?.placement || initialPlacement;
  const stats = best || evaluatePlacement(placement);
  return {
    lectures: Object.fromEntries([...placement.entries()].map(([cid, sec]) => [cid, idOf(sec)])),
    metrics: { avgCampusDays: stats.avgCampusDays, avgIdleMinutes: stats.avgIdleMinutes },
    complete: solved.completeFound,
  };
}

function classifyValidation(validation) {
  const blocking = (validation?.issues || []).filter((i) => i.blocking);
  if (blocking.length) return 'blocked';
  return validation?.complete ? 'ready' : 'draft_with_warnings';
}

async function discoverMissingGroups(termId, { major, semester } = {}) {
  const filter = {
    term: termId,
    major: major ? major : { $in: TEMPLATE_MAJORS },
    semester: semester ? semester : { $gte: 1, $lte: 12 },
    studyGroup: { $gte: 1 },
  };
  const [taggedSections, existingTemplates] = await Promise.all([
    Section.find(filter).select('major semester studyGroup').lean(),
    ScheduleGroup.find({
      term: termId,
      ...(major ? { major } : {}),
      ...(semester ? { semester } : {}),
    }).select('major semester groupNumber').lean(),
  ]);

  const existingKeys = new Set(existingTemplates.map((t) => `${t.major}:${t.semester}:${t.groupNumber}`));
  const candidates = new Map();
  taggedSections.forEach((s) => {
    const key = `${s.major}:${s.semester}:${s.studyGroup}`;
    if (!existingKeys.has(key) && !candidates.has(key)) {
      candidates.set(key, { major: s.major, semester: s.semester, groupNumber: s.studyGroup });
    }
  });

  return {
    existingCount: existingTemplates.length,
    missing: [...candidates.values()].sort(
      (a, b) => a.major.localeCompare(b.major) || (a.semester - b.semester) || (a.groupNumber - b.groupNumber),
    ),
  };
}

/**
 * Preview auto-created templates:
 *   - Single-group mode (`major` + `semester` + `groupNumber`, or `templateId`): auto-picks optimal
 *     clash-free lectures for that one study group (used by TemplateBuilderPage "Auto-pick lectures").
 *   - Batch mode (optional `major` / `semester`): discovers all tagged study groups in the term
 *     without a template yet, auto-picks lectures for each, and validates them.
 */
export async function previewAutoTemplates(rawOptions = {}) {
  const opts = rawOptions ?? {};

  // Single-group auto-pick mode (for TemplateBuilderPage).
  if (opts.templateId || opts.groupNumber != null) {
    let term;
    let major;
    let semester;
    let groupNumber;
    let excludeGroupId = null;
    let editing = null;

    if (opts.templateId) {
      editing = await loadTemplate(opts.templateId);
      ({ term, major, semester, groupNumber } = editing);
      excludeGroupId = editing._id;
    } else {
      term = await resolveTerm(opts.term);
      ({ major, semester } = readCohort(opts));
      groupNumber = readGroupNumber(opts.groupNumber, 'Study group');
    }

    const parts = await loadGroupParts(term._id, major, semester, groupNumber);
    assertGroupHasSlots(parts);
    const fixedPicks = readLecturePicks(opts.lockedLectures);
    const picked = pickBestLecturesForGroup(parts, fixedPicks);
    const effectivePicks = editing ? editLecturePicks(editing, parts, picked.lectures) : picked.lectures;
    const preview = await previewTemplate(parts, effectivePicks, { excludeGroupId });
    return {
      term: { id: idOf(term), name: term.name, season: term.season },
      mode: 'single',
      lectures: effectivePicks,
      metrics: picked.metrics,
      status: classifyValidation(preview.validation),
      preview,
    };
  }

  // Batch cohort/term discovery mode (for AutoCreateTemplatesPage).
  const term = await resolveTerm(opts.term);
  let major = null;
  let semester = null;
  if (opts.major) {
    const m = String(opts.major).trim().toUpperCase();
    if (!TEMPLATE_MAJORS.includes(m)) throw httpError(400, `Major must be one of: ${TEMPLATE_MAJORS.join(', ')}`);
    major = m;
  }
  if (opts.semester != null && opts.semester !== '') {
    const s = Number(opts.semester);
    if (!Number.isInteger(s) || s < 1 || s > 12) throw httpError(400, 'Semester must be a whole number from 1 to 12');
    semester = s;
  }

  const { existingCount, missing } = await discoverMissingGroups(term._id, { major, semester });
  const groups = [];

  // eslint-disable-next-line no-restricted-syntax
  for (const target of missing) {
    // eslint-disable-next-line no-await-in-loop
    const parts = await loadGroupParts(term._id, target.major, target.semester, target.groupNumber);
    if (!parts.templateCourses.length || (!parts.tutorialNumbers.length && !parts.lectures.size)) continue;
    const picked = pickBestLecturesForGroup(parts);
    // eslint-disable-next-line no-await-in-loop
    const preview = await previewTemplate(parts, picked.lectures);
    const status = classifyValidation(preview.validation);
    groups.push({
      major: target.major,
      semester: target.semester,
      groupNumber: target.groupNumber,
      label: templateLabel(target.major, target.semester, target.groupNumber),
      status,
      lectures: picked.lectures,
      metrics: picked.metrics,
      tutorialNumbers: preview.tutorialNumbers,
      courseCount: preview.courses.length,
      courses: preview.courses,
      tutorials: preview.tutorials,
      catalogueGaps: preview.catalogueGaps,
      validation: preview.validation,
    });
  }

  return {
    term: { id: idOf(term), name: term.name, season: term.season },
    mode: 'batch',
    existingCount,
    summary: {
      total: groups.length,
      ready: groups.filter((g) => g.status === 'ready').length,
      draftWithWarnings: groups.filter((g) => g.status === 'draft_with_warnings').length,
      blocked: groups.filter((g) => g.status === 'blocked').length,
    },
    groups,
  };
}

/**
 * Batch-creates selected schedule templates as Drafts (or Published when `autoPublish: true` and
 * the template passes full publish validation). Skips already-existing or blocked groups cleanly.
 */
export async function createAutoTemplates(rawPayload = {}, user) {
  const body = rawPayload ?? {};
  const term = await resolveTerm(body.term);
  assertTermNotEnded(term);

  const requested = body.groups;
  if (!Array.isArray(requested) || !requested.length) {
    throw httpError(400, 'Select at least one study group to create.');
  }
  if (requested.length > 50) throw httpError(400, 'Create at most 50 templates at a time.');

  const autoPublish = Boolean(body.autoPublish);
  const created = [];
  const skipped = [];

  // eslint-disable-next-line no-restricted-syntax
  for (const item of requested) {
    const { major, semester } = readCohort(item || {});
    const groupNumber = readGroupNumber(item?.groupNumber, 'Study group');
    const name = cohortName(major, semester, groupNumber);

    // eslint-disable-next-line no-await-in-loop
    const exists = await ScheduleGroup.exists({ term: term._id, major, semester, groupNumber });
    if (exists) {
      skipped.push({ major, semester, groupNumber, reason: `${name} already has a template in this term.` });
      continue;
    }

    // eslint-disable-next-line no-await-in-loop
    const parts = await loadGroupParts(term._id, major, semester, groupNumber);
    if (!parts.templateCourses.length || (!parts.tutorialNumbers.length && !parts.lectures.size)) {
      skipped.push({ major, semester, groupNumber, reason: `No published offerings or tagged slots exist for ${name}.` });
      continue;
    }

    const picks = item?.lectures ? readLecturePicks(item.lectures) : pickBestLecturesForGroup(parts).lectures;
    const entries = buildEntries(parts, picks);
    // eslint-disable-next-line no-await-in-loop
    const validation = await validateEntries({ parts, entries });
    const blocking = validation.issues.filter((i) => i.blocking);
    if (blocking.length) {
      skipped.push({
        major,
        semester,
        groupNumber,
        reason: blocking.slice(0, 2).map((i) => i.message).join('; '),
      });
      continue;
    }

    const publishNow = autoPublish && validation.complete;
    const label = readLabel(item?.label, templateLabel(major, semester, groupNumber));
    try {
      // eslint-disable-next-line no-await-in-loop
      const doc = await ScheduleGroup.create({
        term: term._id,
        major,
        semester,
        groupNumber,
        label,
        entries,
        status: publishNow ? E.PUBLICATION_STATUS.PUBLISHED : E.PUBLICATION_STATUS.DRAFT,
        ...(publishNow ? { publishedAt: new Date() } : {}),
        createdBy: user._id,
        updatedBy: user._id,
      });
      created.push({
        id: idOf(doc),
        major,
        semester,
        groupNumber,
        label: doc.label,
        status: doc.status,
        tutorialNumbers: doc.tutorialNumbers || [],
      });
    } catch (err) {
      if (err.code === 11000) {
        skipped.push({ major, semester, groupNumber, reason: `${name} was just created by someone else.` });
      } else {
        throw err;
      }
    }
  }

  const publishedCount = created.filter((c) => c.status === E.PUBLICATION_STATUS.PUBLISHED).length;
  const draftCount = created.length - publishedCount;
  const summaryParts = [
    draftCount && `${draftCount} draft${draftCount === 1 ? '' : 's'}`,
    publishedCount && `${publishedCount} published`,
  ].filter(Boolean);
  const message = created.length
    ? `Created ${created.length} schedule template${created.length === 1 ? '' : 's'} (${summaryParts.join(', ')}).`
    : 'No templates were created.';

  return {
    term: { id: idOf(term), name: term.name },
    message,
    created,
    skipped,
  };
}
