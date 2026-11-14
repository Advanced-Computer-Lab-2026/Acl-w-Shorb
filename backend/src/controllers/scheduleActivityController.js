import { getScheduleActivityHistory } from '../services/scheduleActivityService.js';

export async function getGlobalScheduleActivityHistory(req, res) {
  res.json({ activities: await getScheduleActivityHistory() });
}

export async function getStudentScheduleActivityHistory(req, res) {
  res.json({ activities: await getScheduleActivityHistory(req.params.studentId) });
}
