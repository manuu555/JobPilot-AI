import { Router } from 'express';
import { db } from '../db/database.js';
import { asyncHandler, AppError } from '../middleware/errorHandler.js';
import { requireAuth, type AuthRequest } from '../middleware/auth.js';
import type { NotificationDoc } from '../models/types.js';

const router = Router();
router.use(requireAuth);

router.get(
  '/',
  asyncHandler(async (req: AuthRequest, res) => {
    const notifications = await db.find<NotificationDoc>(
      'notifications',
      { userId: req.user!.id },
      { sort: { createdAt: -1 }, limit: 40 }
    );
    const unreadCount = notifications.filter((n) => !n.read).length;
    res.json({ notifications, unreadCount });
  })
);

router.patch(
  '/:id/read',
  asyncHandler(async (req: AuthRequest, res) => {
    const updated = await db.updateOne<NotificationDoc>(
      'notifications',
      { _id: String(req.params.id), userId: req.user!.id },
      { read: true }
    );
    if (!updated) throw new AppError(404, 'Notification not found.');
    res.json({ notification: updated });
  })
);

router.post(
  '/read-all',
  asyncHandler(async (req: AuthRequest, res) => {
    const count = await db.updateMany(
      'notifications',
      { userId: req.user!.id, read: false },
      { read: true }
    );
    res.json({ ok: true, updatedCount: count });
  })
);

export default router;
