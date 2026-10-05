// Profile endpoint used by Req 4.
import api from './axios';

export const getMyProfile = () => api.get('/users/me').then((res) => res.data);
