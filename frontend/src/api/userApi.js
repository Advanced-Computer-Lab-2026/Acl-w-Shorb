import api from './axios';


export const fetchStudents = async (params) => {
  const response = await api.get('/students', { params });
  return response.data;
};

export const fetchStudentById = async (id) => {
  const response = await api.get(`/students/${id}`);
  return response.data;
};