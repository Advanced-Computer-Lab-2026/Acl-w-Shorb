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
  async fetchStudents(params, config = {}) {
    const response = await api.get('/students', { ...config, params });
    return response.data;
  },

  /**
   * Fetch detailed information for a specific student.
   * @param {string} id - The student ID.
   */
  async fetchStudentById(id, config = {}) {
    const response = await api.get(`/students/${id}`, config);
    return response.data;
  },
};
