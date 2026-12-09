import React, { useEffect, useState } from 'react';
import { Alert, PermissionsAndroid, Platform, SafeAreaView, StatusBar, StyleSheet } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import messaging from '@react-native-firebase/messaging';
import { io, Socket } from 'socket.io-client';
import { api, API_ORIGIN, STAFF_TOKEN_KEY, STAFF_USER_KEY } from './config/api';
import { SplashScreen } from './screens/SplashScreen';
import { LoginScreen, StaffProfile } from './screens/LoginScreen';
import { StaffQueueScreen } from './screens/StaffQueueScreen';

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

  useEffect(() => {
    if (!token || !staff) return;
    let unsubTokenRefresh: (() => void) | undefined;
    let unsubForeground: (() => void) | undefined;

    const setupFcm = async () => {
      try {
        if (Platform.OS === 'android' && Platform.Version >= 33) {
          await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
        }
        await messaging().requestPermission();
        const fcmToken = await messaging().getToken();
        if (fcmToken) {
          await api.post('/partner/staff/fcm-token', { fcmToken });
        }
        unsubTokenRefresh = messaging().onTokenRefresh(async (newToken: string) => {
          await api.post('/partner/staff/fcm-token', { fcmToken: newToken }).catch(() => {});
        });
        unsubForeground = messaging().onMessage(async (remoteMessage) => {
          const title = remoteMessage.notification?.title || 'New Alert';
          const body = remoteMessage.notification?.body || '';
          Alert.alert(title, body);
        });
      } catch {
        // Ignore if Google Play Services unavailable on emulator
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
