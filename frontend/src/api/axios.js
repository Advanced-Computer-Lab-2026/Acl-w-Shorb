// The ONE axios instance. withCredentials sends the httpOnly login cookie with every request.
import axios from 'axios';

const api = axios.create({
  baseURL: '/api',
  withCredentials: true,
});

export default api;
