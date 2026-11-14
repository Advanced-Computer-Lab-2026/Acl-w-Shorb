import { getScheduleActivityHistory } from '../services/scheduleActivityService.js';

export async function getGlobalScheduleActivityHistory(req, res) {
  res.json({ activities: await getScheduleActivityHistory(null, req.query) });
}

export async function getStudentScheduleActivityHistory(req, res) {
  res.json({ activities: await getScheduleActivityHistory(req.params.studentId, req.query) });
}
