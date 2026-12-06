import mongoose from 'mongoose';
import admin from 'firebase-admin';
import { Notification, User } from '../models';
import { env } from '../config/env';
import { getIO } from './socketService';

let firebaseInitialized = false;

function initFirebaseIfConfigured(): void {
  if (firebaseInitialized || !env.firebaseServiceAccountJson) return;
  try {
    const serviceAccount = JSON.parse(env.firebaseServiceAccountJson);
    if (!admin.apps.length) {
      admin.initializeApp({
        credential: admin.credential.cert(serviceAccount),
      });
    }
    firebaseInitialized = true;
  } catch (err) {
    console.warn('[FCM] Firebase Admin init skipped:', (err as Error).message);
  }
}

export async function sendNotification(params: {
  recipientType: 'customer' | 'partner' | 'admin';
  recipientId: mongoose.Types.ObjectId | string;
  title: string;
  body: string;
  type: 'order_update' | 'invoice' | 'qr_alert' | 'withdrawal' | 'system';
  data?: Record<string, unknown>;
}): Promise<void> {
  const doc = await Notification.create({
    recipientType: params.recipientType,
    recipientId: params.recipientId,
    title: params.title,
    body: params.body,
    type: params.type,
    data: params.data,
  });

  const io = getIO();
  if (io) {
    io.to(`${params.recipientType}:${String(params.recipientId)}`).emit('notification:new', doc);
  }

  if (params.recipientType === 'customer') {
    initFirebaseIfConfigured();
    if (firebaseInitialized) {
      try {
        const user = await User.findById(params.recipientId).select('fcmTokens');
        if (user && user.fcmTokens.length > 0) {
          await admin.messaging().sendEachForMulticast({
            tokens: user.fcmTokens,
            notification: { title: params.title, body: params.body },
            data: Object.fromEntries(
              Object.entries(params.data || {}).map(([k, v]) => [k, String(v)])
            ),
          });
        }
      } catch (err) {
        console.warn('[FCM] Push failed:', (err as Error).message);
      }
    }
  }
}
