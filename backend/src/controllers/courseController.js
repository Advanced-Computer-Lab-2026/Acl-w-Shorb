// Req 18: Administrator creates a course in the course catalogue.
// The catalogue follows the MET and DMET Curriculum structure (code format, lecture/tutorial/lab hours,
// prerequisites) but is not limited to the courses in that sheet.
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
