import api from './axios';

const BASE_PATH = '/users/me/scheduling-preferences';

export const schedulingPreferenceApi = {
  async getStudentPreferences(studentId, { signal } = {}) {
    const response = await api.get(`/students/${studentId}/scheduling-preferences`, { signal });
    return response.data;
  },

  async getMyPreferences() {
    const response = await api.get(BASE_PATH);
    return response.data;
  },

  async saveMyPreferences({ items, note }) {
    const response = await api.put(BASE_PATH, { items, note });
    return response.data;
  },

  async addMyPreference({ item, note, priority }) {
    const response = await api.post(BASE_PATH, { item, note, priority });
    return response.data;
  },

  async updateMyPreference(preferenceId, { item, note, priority }) {
    const response = await api.patch(`${BASE_PATH}/${preferenceId}`, { item, note, priority });
    return response.data;
  },

  async deleteMyPreference(preferenceId) {
    const response = await api.delete(`${BASE_PATH}/${preferenceId}`);
    return response.data;
  },
};
