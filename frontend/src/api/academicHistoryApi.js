import api from './axios';

export const getMyAcademicHistory = (config) => api.get('/users/me/academic-history', config).then((response) => response.data);
export const getStudentAcademicHistory = (id, config) => api.get(`/students/${id}/academic-history`, config).then((response) => response.data);
