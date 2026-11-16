import { getScheduleActivityHistory } from '../services/scheduleActivityService.js';

function csvCell(value) {
  return `"${String(value ?? '').replace(/"/g, '""')}"`;
}

function activityCsv(activities) {
  const headers = ['Student ID', 'Action', 'Schedule Version', 'Staff Full Name', 'GUC Email', 'Role', 'Date and Time', 'Reopening Reason'];
  const rows = activities.map((activity) => [
    activity.studentId,
    activity.action,
    activity.scheduleVersion,
    activity.staff.fullName,
    activity.staff.email,
    activity.staff.role,
    activity.occurredAt ? new Date(activity.occurredAt).toISOString() : '',
    activity.reopeningReason || '',
  ]);
  return [headers, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
}

export async function getGlobalScheduleActivityHistory(req, res) {
  res.json({ activities: await getScheduleActivityHistory(null, req.query) });
}

export async function getStudentScheduleActivityHistory(req, res) {
  res.json({ activities: await getScheduleActivityHistory(req.params.studentId, req.query) });
}

export async function exportGlobalScheduleActivityHistory(req, res) {
  const csv = activityCsv(await getScheduleActivityHistory(null, req.query));
  res.type('text/csv').set('Content-Disposition', 'attachment; filename="schedule-activity-history.csv"').send(csv);
}

export async function exportStudentScheduleActivityHistory(req, res) {
  const csv = activityCsv(await getScheduleActivityHistory(req.params.studentId, req.query));
  res.type('text/csv').set('Content-Disposition', 'attachment; filename="student-schedule-activity-history.csv"').send(csv);
}
