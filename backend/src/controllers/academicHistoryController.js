import { getStudentAcademicHistory } from '../services/courseHistoryService.js';

// GET /api/users/me/academic-history. Identity always comes from the auth cookie.
export async function getMyAcademicHistory(req, res) {
  res.json(await getStudentAcademicHistory(req.user._id));
}
