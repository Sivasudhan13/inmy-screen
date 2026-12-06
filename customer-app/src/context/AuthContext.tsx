import React, { createContext, useContext, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { GoogleSignin } from '@react-native-google-signin/google-signin';
import messaging from '@react-native-firebase/messaging';
import { io, Socket } from 'socket.io-client';
import { api, BASE_HOST } from '../config/api';

export interface CustomerUser {
  id: string;
  email: string;
  fullName: string;
  mobileNumber?: string;
  isMobileVerified: boolean;
  avatarUrl?: string;
}

interface AuthContextType {
  user: CustomerUser | null;
  token: string | null;
  socket: Socket | null;
  loading: boolean;
  requiresOnboarding: boolean;
  signInWithGoogle: () => Promise<void>;
  signInDev: (email: string, fullName: string) => Promise<void>;
  refreshUser: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);

GoogleSignin.configure({
  webClientId: '', // Set your Google OAuth Web Client ID in production
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<CustomerUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [socket, setSocket] = useState<Socket | null>(null);
  const [loading, setLoading] = useState(true);
  const [requiresOnboarding, setRequiresOnboarding] = useState(false);

  const registerFcm = async () => {
    try {
      await messaging().requestPermission();
      const fcmToken = await messaging().getToken();
      if (fcmToken) {
        await api.post('/auth/fcm-token', { token: fcmToken });
      }
    } catch {
      // FCM skipped on emulators without Play Services
    }
  };

  const refreshUser = async () => {
    try {
      const res = await api.get('/auth/me');
      const u = res.data.data.user;
      setUser({
        id: u._id || u.id,
        email: u.email,
        fullName: u.fullName,
        mobileNumber: u.mobileNumber,
        isMobileVerified: u.isMobileVerified,
        avatarUrl: u.avatarUrl,
      });
      setRequiresOnboarding(!u.isMobileVerified || !u.mobileNumber);
    } catch {
      await logout();
    }
  };

  useEffect(() => {
    AsyncStorage.getItem('ims_customer_token').then(async (saved) => {
      if (saved) {
        setToken(saved);
        await refreshUser();
      }
      setLoading(false);
    });
  }, []);

  useEffect(() => {
    if (!token) {
      socket?.disconnect();
      setSocket(null);
      return;
    }
    const s = io(BASE_HOST, { auth: { token } });
    setSocket(s);
    registerFcm();
    return () => {
      s.disconnect();
    };
  }, [token]);

  const signInWithGoogle = async () => {
    await GoogleSignin.hasPlayServices();
    const response = await GoogleSignin.signIn();
    const idToken = response.data?.idToken || 'google-id-token';
    const res = await api.post('/auth/customer/google', {
      idToken,
      email: response.data?.user?.email,
      fullName: response.data?.user?.name,
      googleId: response.data?.user?.id,
      avatarUrl: response.data?.user?.photo,
    });
    const { token: newToken, user: u, requiresOnboarding: onb } = res.data.data;
    await AsyncStorage.setItem('ims_customer_token', newToken);
    setToken(newToken);
    setUser(u);
    setRequiresOnboarding(onb);
  };

  const signInDev = async (email: string, fullName: string) => {
    const res = await api.post('/auth/customer/google', {
      idToken: 'dev-token',
      email,
      fullName,
    });
    const { token: newToken, user: u, requiresOnboarding: onb } = res.data.data;
    await AsyncStorage.setItem('ims_customer_token', newToken);
    setToken(newToken);
    setUser(u);
    setRequiresOnboarding(onb);
  };

  const logout = async () => {
    await AsyncStorage.removeItem('ims_customer_token');
    setToken(null);
    setUser(null);
    setRequiresOnboarding(false);
  };

  return (
    <AuthContext.Provider
      value={{ user, token, socket, loading, requiresOnboarding, signInWithGoogle, signInDev, refreshUser, logout }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
