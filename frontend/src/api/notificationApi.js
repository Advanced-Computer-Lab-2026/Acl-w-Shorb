import api from './axios';

export const listMyNotifications = ({ unreadOnly = false, limit = 20, cursor } = {}) => api
  .get('/notifications', { params: { unreadOnly: unreadOnly ? 'true' : 'false', limit, cursor } })
  .then((res) => res.data);

const notifyRead = (res) => { window.dispatchEvent(new Event('notifications:read')); return res.data; };
export const getUnreadNotificationCount = () => api.get('/notifications/unread-count').then((res) => res.data.unreadCount);
export const markNotificationRead = (id) => api.patch(`/notifications/${id}/read`).then(notifyRead);

export const markAllNotificationsRead = () => api.patch('/notifications/read-all').then(notifyRead);
