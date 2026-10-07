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

export const fetchStudents = async (params) => {
  const response = await api.get('/students', { params });
  return response.data;
};

export const fetchStudentById = async (id) => {
  const response = await api.get(`/students/${id}`);
  return response.data;
};