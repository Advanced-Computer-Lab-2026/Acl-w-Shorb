import api from './axios';

export const getMyAcademicHistory = () => api.get('/users/me/academic-history').then((response) => response.data);
