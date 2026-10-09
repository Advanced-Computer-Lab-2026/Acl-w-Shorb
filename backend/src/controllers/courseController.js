// Reqs 18-21: Administrator creates, views, updates and deletes courses in the course catalogue.
// The catalogue follows the MET and DMET Curriculum structure (code format, lecture/tutorial/lab hours,
// prerequisites) but is not limited to the courses in that sheet.
import * as E from '../constants/index.js';
import AcademicTerm from '../models/AcademicTerm.js';
import Course from '../models/Course.js';
import CourseOffering from '../models/CourseOffering.js';
import { normalizeCourseCode } from '../models/_shared.js';
import httpError from '../utils/httpError.js';

function readHours(contactHours = {}) {
    const hours = {
        lecture: Number(contactHours.lecture ?? 0),
        tutorial: Number(contactHours.tutorial ?? 0),
        lab: Number(contactHours.lab ?? 0),
    };
    if (Object.values(hours).some((h) => !Number.isInteger(h) || h < 0)) {
        throw httpError(400, 'Lecture, tutorial and lab hours must be whole numbers of 0 or more');
    }
    return hours;
}

// "faculty/major + recommended semester": at least one { major, semester }, each major once.
// ALL = both majors, so it cannot be combined with CS or DMET. Semester range is checked by the model.
const COURSE_MAJORS = [E.MAJORS.CS, E.MAJORS.DMET, 'ALL'];

function readPlacements(placements) {
    if (!Array.isArray(placements) || !placements.length) {
        throw httpError(400, 'At least one major with its recommended semester is required');
    }
    const majors = placements.map((p) => p?.major);
    const invalid = majors.find((m) => !COURSE_MAJORS.includes(m));
    if (invalid !== undefined) throw httpError(400, `Major must be one of: ${COURSE_MAJORS.join(', ')}`);
    const repeated = majors.find((m, i) => majors.indexOf(m) !== i);
    if (repeated) throw httpError(400, `${repeated} is listed more than once`);
    if (majors.includes('ALL') && majors.length > 1) throw httpError(400, 'ALL already covers CS and DMET');
    return placements;
}

// Turns prerequisite codes (e.g. ["CSEN 202", "csen301"]) into Course ids.
// Every code must belong to an existing, non-archived course.
async function resolvePrerequisites(codes, ownCode) {
    if (codes == null) return [];
    if (!Array.isArray(codes)) throw httpError(400, 'Prerequisites must be a list of course codes');

    const wanted = [...new Set(codes.map((c) => normalizeCourseCode(String(c)).toUpperCase()))];
    if (wanted.includes(ownCode.toUpperCase())) throw httpError(400, 'A course cannot be its own prerequisite');
    if (!wanted.length) return [];

    const found = await Course.find({ code: { $in: wanted } }).select('code isArchived');
    const foundCodes = new Set(found.map((c) => c.code.toUpperCase()));
    const missing = wanted.filter((c) => !foundCodes.has(c));
    if (missing.length) throw httpError(400, `Prerequisite course not found: ${missing.join(', ')}`);
    const deleted = found.filter((c) => c.isArchived).map((c) => c.code);
    if (deleted.length) throw httpError(400, `Prerequisite course was deleted: ${deleted.join(', ')}`);

    return found.map((c) => c._id);
}

// Codes stay taken after a course is deleted (archived), so the message says which case it is.
// A deleted course comes back with POST /api/courses/:id/restore, not by adding it again.
async function assertCodeAvailable(code, exceptId) {
    const filter = exceptId ? { code, _id: { $ne: exceptId } } : { code };
    const existing = await Course.findOne(filter).select('isArchived');
    if (existing?.isArchived) {
        throw httpError(409, `Course ${code} was deleted. Restore it from the catalogue instead of adding it again`);
    }
    if (existing) throw httpError(409, `Course ${code} already exists`);
}

// POST /api/courses  → adds a course to the catalogue
// Body: { code, name, contactHours: { lecture, tutorial, lab }, courseType, discipline, faculty,
//         placements: [{ major, semester }], offeringSeasons, prerequisites: [codes], isBachelorProject, description }
export async function createCourse(req, res) {
    const body = req.body ?? {}; // Express 5 leaves req.body undefined when no JSON is sent
    const code = normalizeCourseCode(String(body.code ?? ''));
    if (!code) throw httpError(400, 'Course code is required');

    await assertCodeAvailable(code);

    // Credit hours = "Total Hours" in the curriculum sheet = lecture + tutorial + lab.
    const contactHours = readHours(body.contactHours);
    const creditHours = contactHours.lecture + contactHours.tutorial + contactHours.lab;
    if (creditHours === 0) throw httpError(400, 'A course needs at least one lecture, tutorial or lab hour');

    const course = await Course.create({
        code,
        name: body.name,
        contactHours,
        creditHours,
        courseType: body.courseType,
        discipline: body.discipline,
        faculty: body.faculty,
        placements: readPlacements(body.placements),
        offeringSeasons: body.offeringSeasons,
        prerequisites: await resolvePrerequisites(body.prerequisites, code),
        isBachelorProject: body.isBachelorProject,
        description: body.description,
        createdBy: req.user._id,
    });

    await course.populate('prerequisites', 'code name');
    res.status(201).json({ message: `${course.code} was added to the course catalogue`, course });
}

function readFilter(value, allowed, label) {
    if (value == null || value === '') return undefined;
    if (!allowed.includes(value)) throw httpError(400, `${label} must be one of: ${allowed.join(', ')}`);
    return value;
}

// GET /api/courses?search=&courseType=&major=&semester=&season=&includeArchived=true
// → the catalogue sorted by code (Req 19). Archived courses are hidden unless includeArchived=true.
export async function listCourses(req, res) {
    const { search, semester, includeArchived } = req.query;
    const courseType = readFilter(req.query.courseType, E.values(E.COURSE_TYPES), 'Course type');
    const major = readFilter(req.query.major, E.PLACEMENT_MAJORS, 'Major');
    const season = readFilter(req.query.season, E.values(E.SEASONS), 'Season');

    const filter = {};
    if (includeArchived !== 'true') filter.isArchived = false;
    if (courseType) filter.courseType = courseType;
    if (season) filter.offeringSeasons = season;

    // A common course (major ALL) is taught to CS and DMET, so filtering by either also returns it.
    const majors = major === E.MAJORS.CS || major === E.MAJORS.DMET ? [major, 'ALL'] : [major];

    if (semester != null && semester !== '') {
        const n = Number(semester);
        if (!Number.isInteger(n) || n < 1 || n > 12) throw httpError(400, 'Semester must be a whole number from 1 to 12');
        filter.placements = { $elemMatch: major ? { major: { $in: majors }, semester: n } : { semester: n } };
    } else if (major) {
        filter['placements.major'] = { $in: majors };
    }

    if (search?.trim()) {
        // Escape regex characters so "C++" or "(" are matched literally.
        const pattern = new RegExp(search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
        filter.$or = [{ code: pattern }, { name: pattern }];
    }

    const courses = await Course.find(filter).sort({ code: 1 }).populate('prerequisites', 'code name');
    res.json({ count: courses.length, courses });
}

// Everything the course details page shows (also sent back after a restore).
const findCourseDetails = (id) => Course.findById(id)
    .populate('prerequisites', 'code name creditHours')
    .populate('createdBy updatedBy archivedBy', 'fullName email');

// GET /api/courses/:id  → full details of one course (Req 19)
export async function getCourse(req, res) {
    const course = await findCourseDetails(req.params.id);
    if (!course) throw httpError(404, 'Course not found');
    res.json({ course });
}

// Stops loops like "CSEN 202 requires CSEN 301" when CSEN 301 already requires CSEN 202,
// directly or through other courses. The catalogue is small, so the whole graph is loaded once.
async function assertNoPrerequisiteLoop(courseId, prerequisiteIds) {
    const all = await Course.find().select('code prerequisites').lean();
    const byId = new Map(all.map((c) => [String(c._id), c]));
    const target = String(courseId);

    for (const start of prerequisiteIds.map(String)) {
        const seen = new Set();
        const stack = [start];
        while (stack.length) {
            const id = stack.pop();
            if (id === target) {
                throw httpError(400, `${byId.get(start).code} already requires this course, so it cannot also be its prerequisite`);
            }
            if (!seen.has(id)) {
                seen.add(id);
                stack.push(...(byId.get(id)?.prerequisites || []).map(String));
            }
        }
    }
}

const UPDATABLE_FIELDS = ['code', 'name', 'contactHours', 'courseType', 'discipline', 'faculty', 'placements',
    'offeringSeasons', 'prerequisites', 'isBachelorProject', 'description'];
const SIMPLE_FIELDS = ['name', 'courseType', 'discipline', 'faculty', 'offeringSeasons', 'isBachelorProject', 'description'];

// PATCH /api/courses/:id  → updates a course (Req 20). Only the fields sent are changed;
// same body shape as POST. Sending contactHours recalculates creditHours.
export async function updateCourse(req, res) {
    const body = req.body ?? {};
    if (!UPDATABLE_FIELDS.some((f) => body[f] !== undefined)) throw httpError(400, 'Nothing to update');

    const course = await Course.findById(req.params.id);
    if (!course) throw httpError(404, 'Course not found');
    if (course.isArchived) throw httpError(409, `${course.code} was deleted, so it cannot be updated`);

    if (body.code !== undefined) {
        const code = normalizeCourseCode(String(body.code ?? ''));
        if (!code) throw httpError(400, 'Course code is required');
        await assertCodeAvailable(code, course._id);
        course.code = code;
    }

    if (body.contactHours !== undefined) {
        const current = course.contactHours;
        const contactHours = readHours({
            lecture: current.lecture, tutorial: current.tutorial, lab: current.lab, ...body.contactHours,
        });
        const creditHours = contactHours.lecture + contactHours.tutorial + contactHours.lab;
        if (creditHours === 0) throw httpError(400, 'A course needs at least one lecture, tutorial or lab hour');
        course.contactHours = contactHours;
        course.creditHours = creditHours;
    }

    if (body.placements !== undefined) course.placements = readPlacements(body.placements);

    SIMPLE_FIELDS.forEach((f) => {
        if (body[f] !== undefined) course[f] = body[f];
    });

    if (body.prerequisites !== undefined) {
        const prerequisites = await resolvePrerequisites(body.prerequisites, course.code);
        await assertNoPrerequisiteLoop(course._id, prerequisites);
        course.prerequisites = prerequisites;
    }

    course.updatedBy = req.user._id;
    await course.save();

    await course.populate('prerequisites', 'code name');
    res.json({ message: `${course.code} was updated`, course });
}

// DELETE /api/courses/:id  → removes a course from the catalogue (Req 21).
// Always archives (never hard-deletes) so transcripts, schedules and requests keep pointing at a real course.
// Archived courses are hidden from the catalogue list and cannot be updated.
// Blocked while another active course lists it as a prerequisite, or while it has a course offering in the current or a future term.
export async function deleteCourse(req, res) {
    const course = await Course.findById(req.params.id);
    if (!course) throw httpError(404, 'Course not found');
    if (course.isArchived) throw httpError(409, `${course.code} was already deleted`);

    const dependents = await Course.find({ prerequisites: course._id, isArchived: false }).select('code').sort({ code: 1 });
    if (dependents.length) {
        const codes = dependents.map((c) => c.code).join(', ');
        throw httpError(409, `${course.code} is a prerequisite of ${codes}. Remove it from those courses first`);
    }

    // An offering of a deleted course could still be scheduled by advisors (Reqs 22-27), so block while it has one
    // in the current or a future term. Offerings in finished terms are history and do not block.
    const activeTerms = await AcademicTerm.find({ $or: [{ isCurrent: true }, { termEnd: { $gte: new Date() } }] }).select('_id');
    const offerings = await CourseOffering.find({ course: course._id, term: { $in: activeTerms.map((t) => t._id) } })
        .populate('term', 'name').select('term');
    if (offerings.length) {
        const terms = offerings.map((o) => o.term?.name ?? 'an unknown term').join(', ');
        throw httpError(409, `${course.code} has a course offering in ${terms}. Delete the offering first`);
    }

    course.isArchived = true;
    course.archivedAt = new Date();
    course.archivedBy = req.user._id;
    await course.save();
    res.json({ message: `${course.code} was deleted from the catalogue` });
}

// POST /api/courses/:id/restore  → undoes a delete: the course is back in the catalogue with the same
// code, details and prerequisites. Blocked while one of its prerequisites is itself deleted, because an
// active course must never require a deleted one; that prerequisite has to be restored first.
export async function restoreCourse(req, res) {
    const course = await Course.findById(req.params.id).populate('prerequisites', 'code isArchived');
    if (!course) throw httpError(404, 'Course not found');
    if (!course.isArchived) throw httpError(409, `${course.code} is not deleted`);

    const deletedPrerequisites = course.prerequisites.filter((p) => p.isArchived).map((p) => p.code);
    if (deletedPrerequisites.length) {
        const codes = deletedPrerequisites.join(', ');
        throw httpError(409, `${course.code} requires ${codes}, which ${deletedPrerequisites.length === 1 ? 'is' : 'are'} also deleted. Restore ${codes} first`);
    }

    course.isArchived = false;
    course.archivedAt = undefined;
    course.archivedBy = undefined;
    course.updatedBy = req.user._id;
    await course.save();

    res.json({ message: `${course.code} was restored to the catalogue`, course: await findCourseDetails(course._id) });
}
