import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import {
  AcademicTerm,
  CourseOffering,
  SchedulingPreference,
  Section,
  Student,
} from '../models/index.js';
import { PREFERENCE_KINDS } from '../models/SchedulingPreference.js';
import httpError from '../utils/httpError.js';

const MAX_PREFERENCES = 50;

// GET /api/students/:id/scheduling-preferences (Req 58).
// Match the schedule's active term; never substitute a submission from another term.
export async function getSchedulingPreferencesForStudent(req, res) {
  if (![E.ROLES.ADVISOR, E.ROLES.COORDINATOR].includes(req.user.role)) {
    throw httpError(403, 'Only advisors and coordinators can view student scheduling preferences.');
  }
  if (!mongoose.isValidObjectId(req.params.id)) throw httpError(400, 'Invalid student ID');
  const student = await Student.findById(req.params.id).select('studentType workflow.term').lean();
  if (!student) throw httpError(404, 'Student not found');
  if (student.studentType !== E.STUDENT_TYPES.ADVISING) {
    throw httpError(403, 'Scheduling preferences are only available for advising students.');
  }

  const term = student.workflow?.term
    ? await AcademicTerm.findById(student.workflow.term).select('name advisingDeadline').lean()
    : await AcademicTerm.findOne({ isCurrent: true }).select('name advisingDeadline').lean();
  if (!term && student.workflow?.term) throw httpError(404, 'The student scheduling term was not found.');
  const preference = term ? await SchedulingPreference.findOne({ student: student._id, term: term._id })
    .populate('items.course', 'code name')
    .lean() : null;

  res.set('Cache-Control', 'private, no-store');
  res.json({
    term: term ? { id: String(term._id), name: term.name, advisingDeadline: term.advisingDeadline } : null,
    items: [...(preference?.items || [])].sort((left, right) => left.priority - right.priority),
    note: preference?.note || '',
    updatedAt: preference?.updatedAt || null,
  });
}

function assertAdvisingStudent(user) {
  if (user.role !== E.ROLES.STUDENT || user.studentType !== E.STUDENT_TYPES.ADVISING) {
    throw httpError(403, 'Scheduling preferences are only available to advising students.');
  }
}

async function getCurrentTerm() {
  const term = await AcademicTerm.findOne({ isCurrent: true });
  if (!term) throw httpError(404, 'There is no current academic term.');
  return term;
}

async function getCourseOptions(term, student) {
  const majors = student.major === E.MAJORS.UNDECLARED ? ['ALL'] : ['ALL', student.major];
  const offerings = await CourseOffering.find({
    term: term._id,
    status: E.PUBLICATION_STATUS.PUBLISHED,
    'eligibleGroups.major': { $in: majors },
  })
    .select('course')
    .populate('course', 'code name')
    .lean();

  const courses = new Map();
  offerings.forEach((offering) => {
    if (offering.course) courses.set(String(offering.course._id), offering.course);
  });
  if (!courses.size) return [];

  const sections = await Section.find({
    term: term._id,
    course: { $in: [...courses.keys()] },
  })
    .select('course type groupNumber major')
    .lean();
  // Slots tagged for a major (Reqs 28-30) are numbered per major, so CS and DMET can both have
  // Tutorial 1: show the student's own major's slots (and untagged ones), each number once.
  const ownMajor = (section) => !section.major || student.major === E.MAJORS.UNDECLARED || section.major === student.major;
  const groupsByCourse = new Map();
  sections.filter(ownMajor).forEach((section) => {
    const courseId = String(section.course);
    const groups = groupsByCourse.get(courseId) || [];
    if (!groups.some((g) => g.type === section.type && g.groupNumber === section.groupNumber)) {
      groups.push({ type: section.type, groupNumber: section.groupNumber });
    }
    groupsByCourse.set(courseId, groups);
  });

  return [...courses.entries()]
    .map(([id, course]) => ({
      id,
      code: course.code,
      name: course.name,
      groups: (groupsByCourse.get(id) || []).sort((left, right) => (
        left.type.localeCompare(right.type) || left.groupNumber - right.groupNumber
      )),
    }))
    .sort((left, right) => left.code.localeCompare(right.code));
}

function responseFor(term, preference, courseOptions, now = new Date()) {
  return {
    term: {
      id: String(term._id),
      name: term.name,
      advisingDeadline: term.advisingDeadline,
    },
    items: preference?.items || [],
    note: preference?.note || '',
    updatedAt: preference?.updatedAt || null,
    canEdit: term.isBeforeAdvisingDeadline(now),
    courseOptions,
  };
}

function normalizeItems(items, courseOptions) {
  if (!Array.isArray(items)) throw httpError(400, 'Preferences must be provided as a list.');
  if (items.length > MAX_PREFERENCES) {
    throw httpError(400, `You can submit up to ${MAX_PREFERENCES} preferences.`);
  }

  const allowedCourses = new Map(courseOptions.map((course) => [course.id, course]));
  const priorities = new Set();

  return items.map((item, index) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw httpError(400, `Preference ${index + 1} is invalid.`);
    }
    if (!PREFERENCE_KINDS.includes(item.kind)) {
      throw httpError(400, `Preference ${index + 1} has an invalid type.`);
    }
    if (item.note != null && (typeof item.note !== 'string' || item.note.length > 1000)) {
      throw httpError(400, `The note for preference ${index + 1} must be 1,000 characters or fewer.`);
    }
    if (!Number.isInteger(item.priority) || item.priority < 1 || item.priority > items.length || priorities.has(item.priority)) {
      throw httpError(400, 'Preference priorities must be unique numbers from 1 to the number of preferences.');
    }
    priorities.add(item.priority);

    const normalized = { kind: item.kind, priority: item.priority };
    if (item.note != null && item.note.trim()) normalized.note = item.note.trim();
    if (['preferred_day', 'avoided_day', 'day_off'].includes(item.kind)) {
      // Only teaching days (Sat–Thu): no classes run on Friday.
      if (!E.TEACHING_DAYS.includes(item.day)) throw httpError(400, `Preference ${index + 1} needs a teaching day (Saturday to Thursday).`);
      normalized.day = item.day;
    }

    if (['preferred_time_range', 'avoided_time_range'].includes(item.kind)) {
      if (!Number.isInteger(item.startMinute) || !Number.isInteger(item.endMinute)
        || item.startMinute < 0 || item.endMinute > 1440 || item.endMinute <= item.startMinute) {
        throw httpError(400, `Preference ${index + 1} needs a valid time range.`);
      }
      normalized.startMinute = item.startMinute;
      normalized.endMinute = item.endMinute;
    }

    if (item.kind === 'preferred_group') {
      if (!mongoose.isValidObjectId(item.course)) {
        throw httpError(400, `Preference ${index + 1} needs a valid course.`);
      }
      const course = allowedCourses.get(String(item.course));
      if (!course) throw httpError(400, `Preference ${index + 1} uses a course without a published offering this term.`);
      if (!E.values(E.COMPONENT_TYPES).includes(item.componentType)) {
        throw httpError(400, `Preference ${index + 1} needs a valid class type.`);
      }
      const groupNumber = Number(item.groupNumber);
      const groupExists = Number.isInteger(groupNumber) && groupNumber > 0
        && course.groups.some((group) => group.type === item.componentType && group.groupNumber === groupNumber);
      if (!groupExists) throw httpError(400, `Preference ${index + 1} uses a group that is not offered for that course.`);
      normalized.course = item.course;
      normalized.componentType = item.componentType;
      normalized.groupNumber = groupNumber;
    }

    return normalized;
  });
}

// GET /api/users/me/scheduling-preferences
export async function getMySchedulingPreferences(req, res) {
  assertAdvisingStudent(req.user);
  const term = await getCurrentTerm();
  const [preference, courseOptions] = await Promise.all([
    SchedulingPreference.findOne({ student: req.user._id, term: term._id })
      .populate('items.course', 'code name')
      .lean(),
    getCourseOptions(term, req.user),
  ]);

  res.json(responseFor(term, preference, courseOptions));
}

// POST /api/users/me/scheduling-preferences { item, note, priority }
export async function addMySchedulingPreference(req, res) {
  assertAdvisingStudent(req.user);
  const term = await getCurrentTerm();
  if (!term.isBeforeAdvisingDeadline()) {
    throw httpError(403, 'The advising deadline has passed. Your preferences can no longer be changed.');
  }

  const [courseOptions, current] = await Promise.all([
    getCourseOptions(term, req.user),
    SchedulingPreference.findOne({ student: req.user._id, term: term._id }),
  ]);
  const existingItems = current?.items || [];
  if (existingItems.length >= MAX_PREFERENCES) {
    throw httpError(400, `You can submit up to ${MAX_PREFERENCES} preferences.`);
  }

  const priority = Number(req.body?.priority);
  if (!Number.isInteger(priority) || priority < 1 || priority > existingItems.length + 1) {
    throw httpError(400, `Priority must be between 1 and ${existingItems.length + 1}.`);
  }
  const note = req.body?.note == null ? '' : req.body.note;
  if (typeof note !== 'string' || note.length > 1000) {
    throw httpError(400, 'The note must be 1,000 characters or fewer.');
  }

  const [item] = normalizeItems([{
    ...req.body?.item,
    note: note.trim(),
    priority: 1,
  }], courseOptions);
  item.priority = priority;

  const shiftedItems = existingItems.map((existing) => ({
    ...existing.toObject(),
    priority: existing.priority >= priority ? existing.priority + 1 : existing.priority,
  }));
  let preference = current;
  if (!preference) preference = new SchedulingPreference({ student: req.user._id, term: term._id });
  preference.items = [...shiftedItems, item].sort((left, right) => left.priority - right.priority);
  await preference.save();
  await preference.populate('items.course', 'code name');

  res.status(201).json(responseFor(term, preference, courseOptions));
}

// PATCH /api/users/me/scheduling-preferences/:preferenceId { item, note, priority }
export async function updateMySchedulingPreference(req, res) {
  assertAdvisingStudent(req.user);
  const term = await getCurrentTerm();
  if (!term.isBeforeAdvisingDeadline()) {
    throw httpError(403, 'The advising deadline has passed. Your preferences can no longer be changed.');
  }
  if (!mongoose.isValidObjectId(req.params.preferenceId)) {
    throw httpError(404, 'The scheduling preference was not found.');
  }

  const [courseOptions, preference] = await Promise.all([
    getCourseOptions(term, req.user),
    SchedulingPreference.findOne({ student: req.user._id, term: term._id }),
  ]);
  const existingItems = preference?.items || [];
  const itemIndex = existingItems.findIndex((item) => String(item._id) === req.params.preferenceId);
  if (itemIndex < 0) throw httpError(404, 'The scheduling preference was not found.');

  const existing = existingItems[itemIndex];
  const priority = Number(req.body?.priority);
  if (!Number.isInteger(priority) || priority < 1 || priority > existingItems.length) {
    throw httpError(400, `Priority must be between 1 and ${existingItems.length}.`);
  }
  const note = req.body?.note == null ? '' : req.body.note;
  if (typeof note !== 'string' || note.length > 1000) {
    throw httpError(400, 'The note must be 1,000 characters or fewer.');
  }

  const [updatedItem] = normalizeItems([{
    ...req.body?.item,
    note: note.trim(),
    priority: 1,
  }], courseOptions);
  const previousPriority = existing.priority;
  updatedItem.priority = priority;
  updatedItem._id = existing._id;

  const reorderedItems = existingItems.map((item, index) => {
    if (index === itemIndex) return updatedItem;
    const normalized = item.toObject();
    if (priority < previousPriority && item.priority >= priority && item.priority < previousPriority) {
      normalized.priority += 1;
    } else if (priority > previousPriority && item.priority <= priority && item.priority > previousPriority) {
      normalized.priority -= 1;
    }
    return normalized;
  });
  preference.items = reorderedItems.sort((left, right) => left.priority - right.priority);
  await preference.save();
  await preference.populate('items.course', 'code name');

  res.json(responseFor(term, preference, courseOptions));
}

// DELETE /api/users/me/scheduling-preferences/:preferenceId
export async function deleteMySchedulingPreference(req, res) {
  assertAdvisingStudent(req.user);
  const term = await getCurrentTerm();
  if (!term.isBeforeAdvisingDeadline()) {
    throw httpError(403, 'The advising deadline has passed. Your preferences can no longer be changed.');
  }
  if (!mongoose.isValidObjectId(req.params.preferenceId)) {
    throw httpError(404, 'The scheduling preference was not found.');
  }

  const [courseOptions, preference] = await Promise.all([
    getCourseOptions(term, req.user),
    SchedulingPreference.findOne({ student: req.user._id, term: term._id }),
  ]);
  if (!preference) throw httpError(404, 'The scheduling preference was not found.');

  const remainingItems = preference.items
    .filter((item) => String(item._id) !== req.params.preferenceId)
    .sort((left, right) => left.priority - right.priority);
  if (remainingItems.length === preference.items.length) {
    throw httpError(404, 'The scheduling preference was not found.');
  }

  preference.items = remainingItems.map((item, index) => ({ ...item.toObject(), priority: index + 1 }));
  await preference.save();
  await preference.populate('items.course', 'code name');

  res.json(responseFor(term, preference, courseOptions));
}

// PUT /api/users/me/scheduling-preferences { items, note }
export async function saveMySchedulingPreferences(req, res) {
  assertAdvisingStudent(req.user);
  const term = await getCurrentTerm();
  if (!term.isBeforeAdvisingDeadline()) {
    throw httpError(403, 'The advising deadline has passed. Your preferences can no longer be changed.');
  }

  const note = req.body?.note == null ? '' : req.body.note;
  if (typeof note !== 'string' || note.length > 1000) {
    throw httpError(400, 'The note must be 1,000 characters or fewer.');
  }

  const courseOptions = await getCourseOptions(term, req.user);
  const items = normalizeItems(req.body?.items, courseOptions);
  let preference = await SchedulingPreference.findOne({ student: req.user._id, term: term._id });
  if (!preference) preference = new SchedulingPreference({ student: req.user._id, term: term._id });
  preference.items = items;
  preference.note = note.trim();
  await preference.save();

  res.json(responseFor(term, preference, courseOptions));
}
