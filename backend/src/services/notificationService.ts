import mongoose from 'mongoose';
import admin from 'firebase-admin';
import { Notification, PartnerStaff, User } from '../models';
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

async function dispatchFcmTokens(
  tokens: string[],
  title: string,
  body: string,
  data?: Record<string, unknown>
): Promise<void> {
  if (!tokens.length) return;
  initFirebaseIfConfigured();
  if (!firebaseInitialized) return;
  try {
    await admin.messaging().sendEachForMulticast({
      tokens,
      notification: { title, body },
      data: Object.fromEntries(Object.entries(data || {}).map(([k, v]) => [k, String(v)])),
      android: { priority: 'high' },
    });
  } catch (err) {
    console.warn('[FCM] Push failed:', (err as Error).message);
  }
}

export async function sendNotification(params: {
  recipientType: 'customer' | 'partner' | 'admin' | 'staff';
  recipientId: mongoose.Types.ObjectId | string;
  title: string;
  body: string;
  type: 'order_update' | 'invoice' | 'qr_alert' | 'withdrawal' | 'sos_alert' | 'system';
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
    const user = await User.findById(params.recipientId).select('fcmTokens');
    if (user?.fcmTokens?.length) {
      await dispatchFcmTokens(user.fcmTokens, params.title, params.body, params.data);
    }
  } else if (params.recipientType === 'staff') {
    const staff = await PartnerStaff.findById(params.recipientId).select('fcmTokens');
    if (staff?.fcmTokens?.length) {
      await dispatchFcmTokens(staff.fcmTokens, params.title, params.body, params.data);
    }
  }
}

export async function sendRoleBasedStaffNotification(params: {
  theatreId: mongoose.Types.ObjectId | string;
  roles: Array<'manager' | 'kitchen' | 'delivery' | 'cashier'>;
  title: string;
  body: string;
  type: 'order_update' | 'sos_alert' | 'system';
  data?: Record<string, unknown>;
}): Promise<void> {
  const staffMembers = await PartnerStaff.find({
    theatreId: params.theatreId,
    staffRole: { $in: params.roles },
    isActive: true,
  }).select('_id fcmTokens staffRole');

  if (staffMembers.length === 0) return;

  const io = getIO();
  const allTokens: string[] = [];

  for (const st of staffMembers) {
    const doc = await Notification.create({
      recipientType: 'staff',
      recipientId: st._id,
      title: params.title,
      body: params.body,
      type: params.type,
      data: { ...(params.data || {}), targetRoles: params.roles, staffRole: st.staffRole },
    });
    if (io) {
      io.to(`staff:${String(st._id)}`).emit('notification:new', doc);
    }
    if (Array.isArray(st.fcmTokens)) {
      allTokens.push(...st.fcmTokens);
    }
  }

  if (io) {
    io.to(`theatre:${String(params.theatreId)}`).emit('staff:role_notification', {
      title: params.title,
      body: params.body,
      type: params.type,
      roles: params.roles,
      data: params.data,
    });
  }

  if (allTokens.length > 0) {
    await dispatchFcmTokens([...new Set(allTokens)], params.title, params.body, params.data);
  }
}
