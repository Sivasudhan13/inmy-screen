import { Router } from 'express';
import { Notification } from '../models';
import { asyncHandler } from '../utils/errors';
import { authenticate } from '../middleware/auth';

const router = Router();
router.use(authenticate);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const recipientType = req.auth!.actorType === 'admin' ? 'admin' : req.auth!.actorType === 'customer' ? 'customer' : 'partner';
    const items = await Notification.find({
      recipientType,
      recipientId: req.auth!.sub,
    })
      .sort({ createdAt: -1 })
      .limit(50);
    res.json({ success: true, data: items });
  })
);

router.patch(
  '/:id/read',
  asyncHandler(async (req, res) => {
    await Notification.findByIdAndUpdate(req.params.id, { $set: { isRead: true } });
    res.json({ success: true });
  })
);

export default router;
