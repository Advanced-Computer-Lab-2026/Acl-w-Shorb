import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { ScheduleActivity } from '../models/index.js';
import { activityCsvRow, assertHistoryStudent, historyFilter, HISTORY_FIELDS, listScheduleActivity } from '../services/scheduleActivityService.js';

export async function listHistory(req, res) {
  res.set('Cache-Control', 'private, no-store');
  res.json(await listScheduleActivity(req.query));
}

export async function exportHistory(req, res) {
  const filter = historyFilter(req.query);
  await assertHistoryStudent(req.query.student);
  const cursor = ScheduleActivity.find(filter).select(HISTORY_FIELDS).sort({ at: -1, _id: -1 }).lean().cursor();
  res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="schedule-activity.csv"', 'Cache-Control': 'private, no-store' });
  try {
    const rows = async function* csvRows() {
      yield '\uFEFFStudent ID,Student name,Action,Schedule version,Staff name,Staff email,Staff role,Date and time (UTC),Reopening reason\r\n';
      for await (const entry of cursor) yield activityCsvRow(entry);
    };
    // pipeline handles backpressure and closes the source if a download is cancelled.
    await pipeline(Readable.from(rows()), res);
  } catch (error) {
    res.destroy(error);
  } finally {
    await cursor.close();
  }
}
