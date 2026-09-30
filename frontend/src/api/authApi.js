// Auth endpoints (Req 1, 2, 3). Each function returns the response data.
import api from './axios';

export const login = (credentials) => api.post('/auth/login', credentials).then((res) => res.data);

export const logout = () => api.post('/auth/logout').then((res) => res.data);

export const me = () => api.get('/auth/me').then((res) => res.data);

// Also used for "Resend code".
export const forgotPassword = (email) => api.post('/auth/forgot-password', { email }).then((res) => res.data);

export const verifyOtp = (email, code) => api.post('/auth/verify-otp', { email, code }).then((res) => res.data);

export const resetPassword = (resetToken, password, confirmPassword) => api
  .post('/auth/reset-password', { resetToken, password, confirmPassword })
  .then((res) => res.data);
