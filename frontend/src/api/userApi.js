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
};