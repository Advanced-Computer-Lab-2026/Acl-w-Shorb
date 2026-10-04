// Reqs 18-19: Administrator creates and views courses in the course catalogue.
// The catalogue follows the MET and DMET Curriculum structure (code format, lecture/tutorial/lab hours,
// prerequisites) but is not limited to the courses in that sheet.
import * as E from '../constants/index.js';
import Course from '../models/Course.js';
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

// Turns prerequisite codes (e.g. ["CSEN 202", "csen301"]) into Course ids.
// Every code must belong to an existing, non-archived course.
async function resolvePrerequisites(codes, ownCode) {
    if (codes == null) return [];
    if (!Array.isArray(codes)) throw httpError(400, 'Prerequisites must be a list of course codes');

    const wanted = [...new Set(codes.map((c) => normalizeCourseCode(String(c)).toUpperCase()))];
    if (wanted.includes(ownCode.toUpperCase())) throw httpError(400, 'A course cannot be its own prerequisite');
    if (!wanted.length) return [];

    const found = await Course.find({ code: { $in: wanted }, isArchived: false }).select('code');
    const foundCodes = new Set(found.map((c) => c.code.toUpperCase()));
    const missing = wanted.filter((c) => !foundCodes.has(c));
    if (missing.length) throw httpError(400, `Prerequisite course not found: ${missing.join(', ')}`);

    return found.map((c) => c._id);
}

// POST /api/courses  → adds a course to the catalogue
// Body: { code, name, contactHours: { lecture, tutorial, lab }, courseType, discipline, faculty,
//         placements: [{ major, semester }], offeringSeasons, prerequisites: [codes], isBachelorProject, description }
export async function createCourse(req, res) {
    const body = req.body ?? {}; // Express 5 leaves req.body undefined when no JSON is sent
    const code = normalizeCourseCode(String(body.code ?? ''));
    if (!code) throw httpError(400, 'Course code is required');

    if (await Course.exists({ code })) throw httpError(409, `Course ${code} already exists`);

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
        placements: body.placements,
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

    if (semester != null && semester !== '') {
        const n = Number(semester);
        if (!Number.isInteger(n) || n < 1 || n > 12) throw httpError(400, 'Semester must be a whole number from 1 to 12');
        filter.placements = { $elemMatch: major ? { major, semester: n } : { semester: n } };
    } else if (major) {
        filter['placements.major'] = major;
    }

    if (search?.trim()) {
        // Escape regex characters so "C++" or "(" are matched literally.
        const pattern = new RegExp(search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
        filter.$or = [{ code: pattern }, { name: pattern }];
    }

    const courses = await Course.find(filter).sort({ code: 1 }).populate('prerequisites', 'code name');
    res.json({ count: courses.length, courses });
}

// GET /api/courses/:id  → full details of one course (Req 19)
export async function getCourse(req, res) {
    const course = await Course.findById(req.params.id)
        .populate('prerequisites', 'code name creditHours')
        .populate('createdBy updatedBy archivedBy', 'fullName email');
    if (!course) throw httpError(404, 'Course not found');
    res.json({ course });
}
