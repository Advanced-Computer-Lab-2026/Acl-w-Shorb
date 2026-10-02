import Schedule from '../models/Schedule.js';
import httpError from '../utils/httpError.js';

//GET /api/schedules/student/:studentId
export async function getStudentSchedule(req, res) {
  try {
    const { studentId } = req.params;
    const user = req.user;

    // RBAC Check:
    // 1. If studentId is provided and it's not the logged-in user,
    //    the logged-in user must be an Advisor, Coordinator, or Administrator.
    if (studentId && studentId !== user._id.toString()) {
      const { ROLES } = await import('../constants/index.js');
      const allowedRoles = [ROLES.ADVISOR, ROLES.COORDINATOR, ROLES.ADMINISTRATOR];
      if (!allowedRoles.includes(user.role)) {
        throw httpError(403, 'You do not have permission to view this student\'s schedule.');
      }
    }

    // If no studentId provided, use the logged-in user's ID (my-schedule case)
    const targetStudentId = studentId || user._id;

    // 1. Find the most recent processed or ready-for-review schedule for the student.
    // In a real app, we would filter by a specific 'term'. For now, we take the latest.
    const schedule = await Schedule.findOne({ student: targetStudentId })
      .sort({ processedAt: -1, readyForReviewAt: -1 })
      .populate({
        path: 'items.course',
        select: 'code name creditHours',
      })
      .populate({
        path: 'items.offering',
        select: 'instructors',
      })
      .populate({
        path: 'items.sections.lecture',
      })
      .populate({
        path: 'items.sections.tutorial',
      })
      .populate({
        path: 'items.sections.lab',
      })
      .exec();

    if (!schedule) {
      throw httpError(404, 'No schedule found for this student.');
    }

    // 2. Aggregate into a flat array of "Events" for the frontend grid
    const events = [];

    for (const item of schedule.items) {
      const course = item.course;
      const offering = item.offering;
      const creditHours = item.creditHours || course?.creditHours;

      // Helper to process a section into events
      const processSection = (section, type) => {
        if (!section) return;

        // A section can have multiple meetings per week
        if (section.meetings && Array.isArray(section.meetings)) {
          section.meetings.forEach(meeting => {
            events.push({
              courseCode: course?.code,
              courseName: course?.name,
              type: type, // 'lecture', 'tutorial', or 'lab'
              slotLabel: section.label || `Group ${section.groupNumber}`,
              startTime: meeting.startTime,
              endTime: meeting.endTime,
              day: meeting.day,
              room: meeting.room,
              creditHours: creditHours,
              instructors: offering?.instructors || [],
              // Include section-specific instructor if available
              sectionInstructor: section.instructor ? {
                fullName: section.instructor.fullName,
                user: section.instructor.user
              } : null,
            });
          });
        }
      };

      processSection(item.sections.lecture, 'lecture');
      processSection(item.sections.tutorial, 'tutorial');
      processSection(item.sections.lab, 'lab');
    }

    res.json({
      studentId: schedule.student,
      term: schedule.term,
      state: schedule.state,
      events: events,
    });
  } catch (error) {
    if (error.isHttpError) {
      throw error;
    }
    console.error(`[getStudentSchedule] Error fetching schedule: ${error.message}`);
    throw httpError(500, 'An unexpected error occurred while retrieving the student schedule.');
  }
}

// GET /api/schedules/student/:studentId/versions
/**
 * Fetch available schedule versions/drafts for a given student ID.
 */
export async function getStudentScheduleVersions(req, res) {
  try {
    const { studentId } = req.params;
    const user = req.user;

    // Authorization check: Staff or the student themselves
    if (studentId !== user._id.toString()) {
      const { ROLES } = await import('../constants/index.js');
      const allowedRoles = [ROLES.ADVISOR, ROLES.COORDINATOR, ROLES.ADMINISTRATOR];
      if (!allowedRoles.includes(user.role)) {
        throw httpError(403, 'You do not have permission to view schedule versions for this student.');
      }
    }

    // Retrieve schedules sorted by processing date or creation date
    const schedules = await Schedule.find({ student: studentId })
      .select('_id state kind createdAt updatedAt processedAt readyForReviewAt')
      .sort({ processedAt: -1, createdAt: -1 })
      .lean();

    res.json({ schedules });
  } catch (error) {
    if (error.isHttpError) throw error;
    console.error(`[getStudentScheduleVersions] Error: ${error.message}`);
    throw httpError(500, 'Failed to fetch student schedule versions.');
  }
}
