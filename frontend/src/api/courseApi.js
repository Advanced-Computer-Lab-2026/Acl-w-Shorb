import api from './axios';

export const courseApi = {
  /**
   * Fetch details for a specific course offering, including tutorials, labs, and lectures.
   * @param {string} termId - The MongoDB ObjectId of the academic term.
   * @param {string} courseId - The MongoDB ObjectId of the course.
   */
  async getCourseDetails(termId, courseId) {
    const response = await api.get(`/offerings/${termId}/courses/${courseId}`);
    return response.data;
  },

  /**
   * Fetch current courses for a student.
   * @param {string} studentId - The student's MongoDB ObjectId.
   */
  async getCurrentCourses(studentId, config) {
    const response = await api.get(`/academicRecord/${studentId}/courses/current`, config);
    return response.data;
  }
};
