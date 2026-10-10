import api from './axios';

/**
 * User and student management API.
 */
export const userApi = {
  /**
   * Get the profile of the authenticated user.
   * GET /api/users/me
   */
  async getMyProfile() {
    const response = await api.get('/users/me');
    return response.data;
  },

  /**
   * Search students by name, student ID, or email for staff lookup.
   * @param {string} query - The search term (name, studentId, or email).
   */
  async searchStudents(query) {
    const response = await api.get('/users/search', {
      params: { q: query },
    });
    return response.data;
  },

  /**
   * Every account the Administrator can activate or deactivate.
   * GET /api/users?search=&role=&accountStatus= — Req 10, Administrator only.
   */
  async listUsers(params, config = {}) {
    const response = await api.get('/users', { ...config, params });
    return response.data;
  },

  /**
   * Update a user's account status (active/inactive).
   * PATCH /api/users/:id/status — Req 10, Administrator only.
   */
  async updateAccountStatus(userId, status) {
    const response = await api.patch(`/users/${userId}/status`, { status });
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
   * Advisor filter choices for the student directory (Req 8, 52).
   * GET /api/students/advisor-options
   */
  async fetchAdvisorFilterOptions(config = {}) {
    const response = await api.get('/students/advisor-options', config);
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
