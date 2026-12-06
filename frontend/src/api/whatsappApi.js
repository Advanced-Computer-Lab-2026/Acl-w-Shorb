import api from './axios';

export const whatsappApi = {
  async settings(signal) {
    return (await api.get('/whatsapp/settings', { signal })).data;
  },
  async saveSettings(settings) {
    return (await api.put('/whatsapp/settings', settings)).data;
  },
  async status() {
    return (await api.get('/whatsapp/connection')).data;
  },
  async connect() {
    return (await api.post('/whatsapp/connection')).data;
  },
  async disconnect() {
    await api.delete('/whatsapp/connection');
  },
};
