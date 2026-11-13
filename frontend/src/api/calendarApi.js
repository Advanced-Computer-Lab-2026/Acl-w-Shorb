// Req 116: connect Google Calendar (OAuth) and sync the processed schedule.
import api from './axios';

export const calendarApi = {
  async status() {
    return (await api.get('/calendar/status')).data;
  },

  // Google's consent page URL; the browser is sent there and comes back to /student/calendar.
  async connectUrl() {
    return (await api.get('/calendar/google/connect')).data.url;
  },

  async sync() {
    return (await api.post('/calendar/sync')).data;
  },

  // { removed, leftBehind }: leftBehind events could not be removed because access was already revoked.
  async disconnect() {
    return (await api.delete('/calendar/google')).data;
  },
};
