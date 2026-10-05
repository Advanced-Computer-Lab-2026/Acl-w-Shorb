import api from './axios';

export const listMyNotifications = ({ unreadOnly = false, limit = 20 } = {}) => api
  .get('/notifications', { params: { unreadOnly: unreadOnly ? 'true' : 'false', limit } })
  .then((res) => res.data);

export const markNotificationRead = (id) => api.patch(`/notifications/${id}/read`).then((res) => res.data);

export const markAllNotificationsRead = () => api.patch('/notifications/read-all').then((res) => res.data);
