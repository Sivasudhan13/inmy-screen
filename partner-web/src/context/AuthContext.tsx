import React, { createContext, useContext, useEffect, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import { api, API_ORIGIN } from '../lib/api';

export interface PartnerUser {
  id: string;
  _id?: string;
  name: string;
  email: string;
  actorType: 'partner' | 'staff';
  assignedTheatres?: { _id: string; name: string; theatreCode: string }[];
  theatreId?: string;
  mustChangePassword?: boolean;
  qrGenerationPolicy?: string;
  permissions?: Record<string, boolean>;
}

interface AuthContextType {
  user: PartnerUser | null;
  token: string | null;
  socket: Socket | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  clearMustChangePassword: () => void;
  logout: () => void;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<PartnerUser | null>(null);
  const [token, setToken] = useState<string | null>(() => localStorage.getItem('ims_partner_token'));
  const [socket, setSocket] = useState<Socket | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!token) {
      setLoading(false);
      return;
    }
    api
      .get('/auth/me')
      .then((res) => {
        const d = res.data.data;
        if (d.actorType === 'partner' || d.actorType === 'staff') {
          setUser({ ...d.user, id: d.user._id || d.user.id, actorType: d.actorType });
        } else {
          logout();
        }
      })
      .catch(() => logout())
      .finally(() => setLoading(false));
  }, [token]);

  useEffect(() => {
    if (!token) {
      socket?.disconnect();
      setSocket(null);
      return;
    }
    const s = io(API_ORIGIN || '/', { auth: { token } });
    setSocket(s);
    return () => {
      s.disconnect();
    };
  }, [token]);

  const login = async (email: string, password: string) => {
    const res = await api.post('/auth/partner/login', { email, password });
    const data = res.data.data;
    localStorage.setItem('ims_partner_token', data.token);
    setToken(data.token);
    const u = data.partner || data.staff;
    setUser({ ...u, actorType: data.actorType });
  };

  const logout = () => {
    localStorage.removeItem('ims_partner_token');
    setToken(null);
    setUser(null);
  };

  const clearMustChangePassword = () => {
    setUser((prev) => (prev ? { ...prev, mustChangePassword: false } : prev));
  };

  return (
    <AuthContext.Provider value={{ user, token, socket, loading, login, clearMustChangePassword, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
