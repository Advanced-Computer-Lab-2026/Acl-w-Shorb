import { Router } from 'express';
import {
	listMyNotifications,
  getUnreadCount,
	markNotificationUnread,
	markNotificationRead,
	markAllNotificationsRead,
} from '../controllers/notificationController.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

router.use(requireAuth);
router.get('/', listMyNotifications);
router.get('/unread-count', getUnreadCount);
router.patch('/read-all', markAllNotificationsRead);
router.patch('/:id/read', markNotificationRead);
router.patch('/:id/unread', markNotificationUnread);

export default router;
