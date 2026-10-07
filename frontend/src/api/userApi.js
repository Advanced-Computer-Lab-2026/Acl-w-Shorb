import api from './axios';

export const userApi = {
  /**
   * Search students by name, student ID, or email for staff lookup.
   * @param {string} query - The search search term (name, studentId, or email).
   */
  async searchStudents(query) {
    const response = await api.get('/users/search', {
      params: { q: query },
    });
    return response.data;
  },

  /**
   * Fetch a list of students with optional filtering parameters.
   * @param {object} params - Filtering and pagination parameters.
   */
  async fetchStudents(params) {
    const response = await api.get('/students', { params });
    return response.data;
  },

  /**
   * Fetch detailed information for a specific student.
   * @param {string} id - The student ID.
   */
  async fetchStudentById(id) {
    const response = await api.get(`/students/${id}`);
    return response.data;
  },
};