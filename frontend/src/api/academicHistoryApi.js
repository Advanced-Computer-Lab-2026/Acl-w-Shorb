import api from './axios';

export const getMyAcademicHistory = () => api.get('/users/me/academic-history').then((response) => response.data);

export const searchStudentsByName = (name) =>
  api.get('/students/search', { params: { name } }).then((response) => response.data);

export const lookupStudentById = (studentId) =>
  api.get('/students/lookup', { params: { studentId } }).then((response) => response.data);

export const getSelectedStudentAcademicHistory = (studentId) =>
  api.get(`/students/${encodeURIComponent(studentId)}/academic-history`).then((response) => response.data);
