const cairoDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Africa/Cairo', dateStyle: 'short' });

export function recentHistoryDates(days, now = new Date()) {
  const to = cairoDay.format(now);
  const start = new Date(`${to}T00:00:00Z`);
  start.setUTCDate(start.getUTCDate() - days + 1);
  return { from: start.toISOString().slice(0, 10), to };
}

export function scheduleActivityCsv(activities) {
  const headers = ['Student ID', 'Action', 'Schedule Version', 'Staff Full Name', 'GUC Email', 'Role', 'Date and Time', 'Reopening Reason'];
  const rows = activities.map((activity) => [
    activity.studentId,
    activity.action,
    activity.scheduleVersion,
    activity.staff?.fullName,
    activity.staff?.email,
    activity.staff?.role,
    activity.occurredAt,
    activity.reopeningReason,
  ]);
  return [headers, ...rows]
    .map((row) => row.map((cell) => `"${String(cell ?? '').replaceAll('"', '""')}"`).join(','))
    .join('\r\n');
}
