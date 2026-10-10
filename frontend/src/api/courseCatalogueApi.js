// Course catalogue endpoints (Reqs 18-21, administrator only). Each function returns the response data.
// Separate from courseApi.js, which covers term offerings and a student's current courses.
import api from './axios';

// Drops empty filters so the URL only carries the ones in use.
const withoutEmpty = (params) => Object.fromEntries(
  Object.entries(params).filter(([, v]) => v !== '' && v != null && v !== false),
);

// params: { search, courseType, major, semester, season, includeArchived }
export const listCourses = (params = {}) => api.get('/courses', { params: withoutEmpty(params) }).then((res) => res.data);

export const getCourse = (id) => api.get(`/courses/${id}`).then((res) => res.data);

export const createCourse = (course) => api.post('/courses', course).then((res) => res.data);

export const importCourses = (csv) => api.post('/courses/import', csv, {
  headers: { 'Content-Type': 'text/csv; charset=utf-8' },
}).then((res) => res.data);

// Send only the fields that changed.
export const updateCourse = (id, changes) => api.patch(`/courses/${id}`, changes).then((res) => res.data);

export const deleteCourse = (id) => api.delete(`/courses/${id}`).then((res) => res.data);

// Undoes a delete. Returns { message, course } with the restored course's full details.
export const restoreCourse = (id) => api.post(`/courses/${id}/restore`).then((res) => res.data);
