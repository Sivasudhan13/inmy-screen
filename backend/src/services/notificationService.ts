import mongoose from 'mongoose';
import admin from 'firebase-admin';
import { Notification, PartnerStaff, User } from '../models';
import { env } from '../config/env';
import { getIO } from './socketService';

let firebaseInitialized = false;
let firebaseInitAttempted = false;

function initFirebaseIfConfigured(): boolean {
  if (firebaseInitialized) return true;
  if (firebaseInitAttempted) return false;
  firebaseInitAttempted = true;

  if (!env.firebaseServiceAccountJson) {
    console.warn(
      '[FCM] FIREBASE_SERVICE_ACCOUNT_JSON is not set. ' +
      'Push notifications will not be delivered. ' +
      'Set this env var in production to enable FCM pushes.'
    );
    return false;
  }

  try {
    const serviceAccount = JSON.parse(env.firebaseServiceAccountJson);
    if (!admin.apps.length) {
      admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
    }
    firebaseInitialized = true;
    console.info('[FCM] Firebase Admin initialized successfully.');
    return true;
  } catch (err) {
    console.error('[FCM] Firebase Admin init failed:', (err as Error).message);
    return false;
  }
}

async function dispatchFcmTokens(
  tokens: string[],
  title: string,
  body: string,
  data?: Record<string, unknown>,
  type?: string
): Promise<void> {
  if (!tokens.length) return;
  if (!initFirebaseIfConfigured()) return;

  const cleanTokens = [...new Set(tokens.filter(Boolean))];
  if (!cleanTokens.length) return;

  const isSos = type === 'sos_alert';
  const channelId = isSos ? 'ims_sos' : 'ims_orders';

  try {
    const result = await admin.messaging().sendEachForMulticast({
      tokens: cleanTokens,
      notification: { title, body },
      data: Object.fromEntries(
        Object.entries(data || {}).map(([k, v]) => [k, String(v)])
      ),
      android: {
        priority: 'high',
        notification: {
          channelId,
          sound: 'default',
        },
      },
      apns: {
        payload: { aps: { sound: 'default', badge: 1 } },
      },
    });

    const failed = result.responses.filter((r) => !r.success);
    if (failed.length) {
      console.warn(`[FCM] ${failed.length}/${cleanTokens.length} tokens failed:`,
        failed.map((r) => r.error?.message).join(', '));
    }
  } catch (err) {
    console.error('[FCM] Push dispatch error:', (err as Error).message);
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
      await dispatchFcmTokens(user.fcmTokens, params.title, params.body, params.data, params.type);
    }
  } else if (params.recipientType === 'staff') {
    const staff = await PartnerStaff.findById(params.recipientId).select('fcmTokens');
    if (staff?.fcmTokens?.length) {
      await dispatchFcmTokens(staff.fcmTokens, params.title, params.body, params.data, params.type);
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

    // Socket.IO — real-time delivery when app is open
    if (io) {
      io.to(`staff:${String(st._id)}`).emit('notification:new', doc);
    }

    if (Array.isArray(st.fcmTokens)) {
      allTokens.push(...st.fcmTokens);
    }
  }

  // Broadcast role-based event to theatre room (all connected staff in theatre)
  if (io) {
    io.to(`theatre:${String(params.theatreId)}`).emit('staff:role_notification', {
      title: params.title,
      body: params.body,
      type: params.type,
      roles: params.roles,
      data: params.data,
    });
  }

  // FCM push — delivers when app is in background or killed
  if (allTokens.length > 0) {
    await dispatchFcmTokens(allTokens, params.title, params.body, params.data, params.type);
  }
}
