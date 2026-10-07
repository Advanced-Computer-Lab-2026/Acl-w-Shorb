import CourseOffering from  '../models/CourseOffering.js';

// GET /api/offerings/:termId/courses/:courseId
export async function getCourseDetails (req, res) {
  try {
    const { termId, courseId } = req.params;
    const offering = await CourseOffering.findOne({ term: termId, course: courseId, status: 'published' })
      .populate('course') // If you have a base Course schema to get overall credit hours
      .populate('instructors.user', 'fullName')
      .populate('sections'); // Populates the virtual defined in your schema

    if (!offering) return res.status(404).json({ message: 'Course offering not found' });

    res.json(offering);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch course details' });
  }
};