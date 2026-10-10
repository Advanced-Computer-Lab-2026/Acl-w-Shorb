import { importCoursesCsv } from '../services/courseImportService.js';
import httpError from '../utils/httpError.js';

export async function importCourses(req, res) {
  if (!req.is('text/csv')) throw httpError(415, 'Upload the file as text/csv.');
  const result = await importCoursesCsv(req.body, req.user._id);
  res.json({ message: `Import complete: ${result.created} created, ${result.updated} updated.`, ...result });
}
