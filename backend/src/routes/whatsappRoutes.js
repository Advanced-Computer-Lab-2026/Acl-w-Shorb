import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { connectionStatus, disconnectWhatsApp, startConnection } from '../services/whatsappService.js';

const router = Router();
router.use(requireAuth);

router.get('/connection', async (req, res) => {
  res.set('Cache-Control', 'no-store').json(await connectionStatus(req.user._id));
});

router.post('/connection', async (req, res) => {
  res.set('Cache-Control', 'no-store').json(await startConnection(req.user._id));
});

router.delete('/connection', async (req, res) => {
  await disconnectWhatsApp(req.user._id);
  res.sendStatus(204);
});

export default router;
