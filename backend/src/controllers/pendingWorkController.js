import { pendingWork } from '../services/pendingWorkService.js';

export async function getPendingWork(req, res) {
  res.set('Cache-Control', 'private, no-store');
  res.json(await pendingWork(req.query));
}
