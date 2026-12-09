import React, { useEffect, useState } from 'react';
import { Alert, PermissionsAndroid, Platform, SafeAreaView, StatusBar, StyleSheet } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import messaging, { FirebaseMessagingTypes } from '@react-native-firebase/messaging';
import { io, Socket } from 'socket.io-client';
import { api, API_ORIGIN, STAFF_TOKEN_KEY, STAFF_USER_KEY } from './config/api';
import { SplashScreen } from './screens/SplashScreen';
import { LoginScreen, StaffProfile } from './screens/LoginScreen';
import { StaffQueueScreen } from './screens/StaffQueueScreen';

/**
 * Background & killed-state message handler.
 * Must be registered OUTSIDE the component, before any React rendering.
 * Displays an Alert is not possible in background; the notification is shown
 * automatically by FCM via the notification payload.
 */
messaging().setBackgroundMessageHandler(async (_remoteMessage: FirebaseMessagingTypes.RemoteMessage) => {
  // No-op: FCM shows the notification automatically via the notification payload.
  // Data-only messages can be processed here if needed in the future.
});

export default function App() {
  const [booting, setBooting] = useState(true);
  const [splashMinDone, setSplashMinDone] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [staff, setStaff] = useState<StaffProfile | null>(null);
  const [socket, setSocket] = useState<Socket | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setSplashMinDone(true), 1500);
    Promise.all([
      AsyncStorage.getItem(STAFF_TOKEN_KEY),
      AsyncStorage.getItem(STAFF_USER_KEY),
    ])
      .then(([t, u]) => {
        if (t && u) {
          setToken(t);
          setStaff(JSON.parse(u));
        }
      })
      .finally(() => setBooting(false));
    return () => clearTimeout(timer);
  }, []);

  // Socket.IO — reconnects whenever token changes
  useEffect(() => {
    if (!token) {
      setSocket(null);
      return;
    }
    const s = io(API_ORIGIN, { auth: { token }, transports: ['polling', 'websocket'] });
    setSocket(s);
    return () => {
      s.disconnect();
    };
  }, [token]);

  // FCM setup — runs once after login
  useEffect(() => {
    if (!token || !staff) return;
    let unsubTokenRefresh: (() => void) | undefined;
    let unsubForeground: (() => void) | undefined;

    const registerFcmToken = async (fcmToken: string) => {
      try {
        await api.post('/partner/staff/fcm-token', { fcmToken });
      } catch {
        // Non-fatal: token will be re-registered on next app open
      }
    };

    const setupFcm = async () => {
      try {
        // Android 13+ requires explicit POST_NOTIFICATIONS permission
        if (Platform.OS === 'android' && Platform.Version >= 33) {
          const granted = await PermissionsAndroid.request(
            PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS
          );
          if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
            console.warn('[FCM] POST_NOTIFICATIONS permission denied');
          }
        }

        // iOS: request permission
        const authStatus = await messaging().requestPermission();
        const isAuthorized =
          authStatus === messaging.AuthorizationStatus.AUTHORIZED ||
          authStatus === messaging.AuthorizationStatus.PROVISIONAL;

        if (Platform.OS === 'ios' && !isAuthorized) {
          console.warn('[FCM] iOS notification permission not granted');
        }

        // Register FCM token with backend
        const fcmToken = await messaging().getToken();
        if (fcmToken) {
          await registerFcmToken(fcmToken);
        }

        // Refresh FCM token when it rotates
        unsubTokenRefresh = messaging().onTokenRefresh(async (newToken: string) => {
          await registerFcmToken(newToken);
        });

        // Foreground messages — app is open and in front
        unsubForeground = messaging().onMessage(async (remoteMessage: FirebaseMessagingTypes.RemoteMessage) => {
          const title = remoteMessage.notification?.title || 'New Alert';
          const body = remoteMessage.notification?.body || '';
          Alert.alert(title, body);
        });

        // App opened by tapping a notification while in background (not killed)
        messaging().onNotificationOpenedApp((_remoteMessage: FirebaseMessagingTypes.RemoteMessage) => {
          // App is already open — no extra navigation needed for staff app
        });

        // App was killed — tapping the notification cold-starts the app
        const initialMessage = await messaging().getInitialNotification();
        if (initialMessage) {
          // App was opened from a killed state via notification tap — no-op for now
          // Future: deep-link to specific order or SOS tab
        }
      } catch (err) {
        // Silently ignore on emulators without Google Play Services
        console.warn('[FCM] Setup failed:', (err as Error).message);
      }
    };

    setupFcm();
    return () => {
      unsubTokenRefresh?.();
      unsubForeground?.();
    };
  }, [token, staff]);

  const handleLoginSuccess = async (newToken: string, newStaff: StaffProfile) => {
    await AsyncStorage.setItem(STAFF_TOKEN_KEY, newToken);
    await AsyncStorage.setItem(STAFF_USER_KEY, JSON.stringify(newStaff));
    setToken(newToken);
    setStaff(newStaff);
  };

  const handleLogout = async () => {
    // Clear FCM token from backend on logout so stale tokens don't trigger pushes
    try {
      const fcmToken = await messaging().getToken();
      if (fcmToken) {
        await api.post('/partner/staff/fcm-token-remove', { fcmToken }).catch(() => {});
      }
    } catch {
      // Non-fatal
    }
    await AsyncStorage.multiRemove([STAFF_TOKEN_KEY, STAFF_USER_KEY]);
    setToken(null);
    setStaff(null);
  };

  if (booting || !splashMinDone) {
    return (
      <SafeAreaView style={styles.root}>
        <StatusBar barStyle="light-content" backgroundColor="#0B0C0E" />
        <SplashScreen />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.root}>
      <StatusBar barStyle="light-content" backgroundColor="#0B0C0E" />
      {token && staff ? (
        <StaffQueueScreen staff={staff} socket={socket} onLogout={handleLogout} />
      ) : (
        <LoginScreen onLoginSuccess={handleLoginSuccess} />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0B0C0E' },
});
