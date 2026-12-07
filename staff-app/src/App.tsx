import React, { useEffect, useState } from 'react';
import { SafeAreaView, StatusBar, StyleSheet } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { io, Socket } from 'socket.io-client';
import { API_ORIGIN, STAFF_TOKEN_KEY, STAFF_USER_KEY } from './config/api';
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
    const s = io(API_ORIGIN, { auth: { token }, transports: ['websocket'] });
    setSocket(s);
    return () => {
      s.disconnect();
    };
  }, [token]);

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
