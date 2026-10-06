import api from './axios';

export const getMyWallet = () => api.get('/users/me/wallet').then((response) => response.data);
