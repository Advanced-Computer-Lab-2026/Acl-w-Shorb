import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { connectionStatus, disconnectWhatsApp, startConnection } from '../services/whatsappService.js';
import { getWhatsAppSettings, saveWhatsAppSettings } from '../services/whatsappSettings.js';

const router = Router();
router.use(requireAuth);

router.get('/settings', async (req, res) => {
  res.set('Cache-Control', 'no-store').json(await getWhatsAppSettings(req.user));
});

router.put('/settings', async (req, res) => {
  res.set('Cache-Control', 'no-store').json(await saveWhatsAppSettings(req.user, req.body));
});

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
