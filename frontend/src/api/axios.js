// The ONE axios instance. withCredentials sends the httpOnly login cookie with every request.
import axios from 'axios';

const api = axios.create({
  baseURL: 'http://localhost:5000/api',
  withCredentials: true,
});

export default api;
