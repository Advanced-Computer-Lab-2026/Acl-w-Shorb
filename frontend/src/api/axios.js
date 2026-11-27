// The ONE axios instance. withCredentials sends the httpOnly login cookie with every request.
import axios from 'axios';

const api = axios.create({
  baseURL: 'http://localhost:5000/api',
  withCredentials: true,
});

// Session expiry. When a protected call answers 401 (session expired or logged out elsewhere), the page shows its
// error as usual ("Your session has expired. Please log in again." with Try again). The NEXT request, e.g. the one
// "Try again" sends, is not sent: the app goes to the login page instead (AuthProvider registers what to do).
// Calls to /auth/* (login, me, logout, password reset) are never affected.
let sessionLost = false;
let onSessionLost = () => {};

const isAuthCall = (url = '') => url.startsWith('/auth/');

export function setSessionLostHandler(handler) {
  onSessionLost = handler;
}

// Called after a successful login, so requests are sent again.
export function resetSession() {
  sessionLost = false;
}

api.interceptors.request.use((config) => {
  if (sessionLost && !isAuthCall(config.url)) {
    onSessionLost();
    return Promise.reject(new axios.CanceledError('Your session has expired. Please log in again.'));
  }
  return config;
});

api.interceptors.response.use(undefined, (error) => {
  if (error.response?.status === 401 && !isAuthCall(error.config?.url)) sessionLost = true;
  return Promise.reject(error);
});

export default api;
