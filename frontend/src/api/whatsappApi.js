import api from './axios';

export const whatsappApi = {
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
