import api from './axios';

export const getMySchedule = () => api.get('/schedules/me').then((res) => res.data);
