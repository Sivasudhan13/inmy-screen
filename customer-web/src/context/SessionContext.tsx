import React, { createContext, useContext, useEffect, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import { api, API_ORIGIN } from '../lib/api';

export interface VerifiedSeatInfo {
  qrId: string;
  theatre: {
    id: string;
    name: string;
    city: string;
    codEnabled: boolean;
    logoUrl?: string;
    managerPhone?: string;
  };
  screen: { id: string; name: string };
  seat: { id: string; seatCode: string; rowLabel: string; seatType: string };
  showSession: {
    id: string;
    movieTitle: string;
    showTimeLabel: string;
    orderingCutoffTime: string;
    endTime: string;
  };
}

export interface ProductVariant {
  _id: string;
  name: string;
  priceDelta: number;
  isDefault: boolean;
}

export interface ProductAddon {
  _id: string;
  name: string;
  price: number;
}

export interface MenuProduct {
  _id: string;
  theatreId: string;
  categoryId: string;
  name: string;
  description?: string;
  imageUrl?: string;
  price: number;
  discountPercent: number;
  taxPercent: number;
  prepTimeMinutes: number;
  isVeg: boolean;
  inStock: boolean;
  variants: ProductVariant[];
  addons: ProductAddon[];
}

export interface CartItem {
  key: string;
  product: MenuProduct;
  variant?: ProductVariant;
  addons: ProductAddon[];
  quantity: number;
  specialInstructions?: string;
}

export interface CustomerUser {
  id: string;
  email: string;
  fullName: string;
  mobileNumber?: string;
  isMobileVerified: boolean;
  avatarUrl?: string;
}

interface SessionContextType {
  verifiedSeat: VerifiedSeatInfo | null;
  setVerifiedSeat: (info: VerifiedSeatInfo | null) => void;
  seatOrderingSessionId: string | null;
  setSeatOrderingSessionId: (id: string | null) => void;
  cart: CartItem[];
  addToCart: (item: Omit<CartItem, 'key'>) => void;
  updateCartQty: (key: string, delta: number) => void;
  removeFromCart: (key: string) => void;
  clearCart: () => void;
  user: CustomerUser | null;
  token: string | null;
  socket: Socket | null;
  setAuthSession: (token: string, user: CustomerUser) => void;
  logout: () => void;
  liveBanner: string | null;
  dismissLiveBanner: () => void;
  theme: 'dark' | 'light';
  toggleTheme: () => void;
}

const SessionContext = createContext<SessionContextType | null>(null);

const SEAT_STORAGE_KEY = 'ims_verified_seat_v1';
const CART_STORAGE_KEY = 'ims_cart_v1';

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [verifiedSeat, setVerifiedSeatState] = useState<VerifiedSeatInfo | null>(() => {
    try {
      const raw = localStorage.getItem(SEAT_STORAGE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });

  const [seatOrderingSessionId, setSeatOrderingSessionId] = useState<string | null>(() =>
    localStorage.getItem('ims_seat_session_id')
  );

  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const raw = localStorage.getItem(CART_STORAGE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  const [token, setToken] = useState<string | null>(() => localStorage.getItem('ims_web_customer_token'));
  const [user, setUser] = useState<CustomerUser | null>(null);
  const [socket, setSocket] = useState<Socket | null>(null);
  const [liveBanner, setLiveBanner] = useState<string | null>(null);
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    const saved = localStorage.getItem('ims_customer_theme');
    return saved === 'light' ? 'light' : 'dark';
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'light') root.classList.add('light');
    else root.classList.remove('light');
    localStorage.setItem('ims_customer_theme', theme);
  }, [theme]);

  const toggleTheme = () => setTheme((t) => (t === 'dark' ? 'light' : 'dark'));

  useEffect(() => {
    if (!token) return;
    api
      .get('/auth/me')
      .then((res) => {
        if (res.data?.data?.actorType === 'customer') {
          const u = res.data.data.user;
          setUser({
            id: u._id || u.id,
            email: u.email,
            fullName: u.fullName,
            mobileNumber: u.mobileNumber,
            isMobileVerified: u.isMobileVerified,
            avatarUrl: u.avatarUrl,
          });
        }
      })
      .catch(() => {
        localStorage.removeItem('ims_web_customer_token');
        setToken(null);
        setUser(null);
      });
  }, [token]);

  useEffect(() => {
    if (!token) {
      socket?.disconnect();
      setSocket(null);
      return;
    }
    const s = io(API_ORIGIN || '/', { auth: { token } });
    s.on('notification:new', (notif: { title: string; body: string }) => {
      setLiveBanner(`${notif.title}: ${notif.body}`);
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        new Notification(notif.title, { body: notif.body });
      }
    });
    setSocket(s);
    return () => {
      s.disconnect();
    };
  }, [token]);

  const setVerifiedSeat = (info: VerifiedSeatInfo | null) => {
    if (info && verifiedSeat && verifiedSeat.theatre.id !== info.theatre.id) {
      // Prevent cross-theatre cart mixing
      setCart([]);
      localStorage.removeItem(CART_STORAGE_KEY);
    }
    setVerifiedSeatState(info);
    if (info) {
      localStorage.setItem(SEAT_STORAGE_KEY, JSON.stringify(info));
    } else {
      localStorage.removeItem(SEAT_STORAGE_KEY);
    }
  };

  const persistSessionId = (id: string | null) => {
    setSeatOrderingSessionId(id);
    if (id) localStorage.setItem('ims_seat_session_id', id);
    else localStorage.removeItem('ims_seat_session_id');
  };

  const persistCart = (next: CartItem[]) => {
    setCart(next);
    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(next));
  };

  const addToCart = (item: Omit<CartItem, 'key'>) => {
    if (verifiedSeat && item.product.theatreId !== verifiedSeat.theatre.id) return;
    const addonKey = item.addons
      .map((a) => a._id)
      .sort()
      .join(',');
    const key = `${item.product._id}:${item.variant?._id || 'base'}:${addonKey}`;
    const existing = cart.find((c) => c.key === key);
    if (existing) {
      persistCart(
        cart.map((c) => (c.key === key ? { ...c, quantity: c.quantity + item.quantity } : c))
      );
    } else {
      persistCart([...cart, { ...item, key }]);
    }
  };

  const updateCartQty = (key: string, delta: number) => {
    persistCart(
      cart
        .map((c) => (c.key === key ? { ...c, quantity: c.quantity + delta } : c))
        .filter((c) => c.quantity > 0)
    );
  };

  const removeFromCart = (key: string) => {
    persistCart(cart.filter((c) => c.key !== key));
  };

  const clearCart = () => persistCart([]);

  const setAuthSession = (newToken: string, newUser: CustomerUser) => {
    localStorage.setItem('ims_web_customer_token', newToken);
    setToken(newToken);
    setUser(newUser);
  };

  const logout = () => {
    localStorage.removeItem('ims_web_customer_token');
    setToken(null);
    setUser(null);
  };

  return (
    <SessionContext.Provider
      value={{
        verifiedSeat,
        setVerifiedSeat,
        seatOrderingSessionId,
        setSeatOrderingSessionId: persistSessionId,
        cart,
        addToCart,
        updateCartQty,
        removeFromCart,
        clearCart,
        user,
        token,
        socket,
        setAuthSession,
        logout,
        liveBanner,
        dismissLiveBanner: () => setLiveBanner(null),
        theme,
        toggleTheme,
      }}
    >
      {children}
    </SessionContext.Provider>
  );
}

export function useSession() {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession must be used inside SessionProvider');
  return ctx;
}
