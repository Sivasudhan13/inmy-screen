import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  Linking,
  NativeModules,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  Vibration,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Socket } from 'socket.io-client';
import { api } from '../config/api';
import { StaffProfile } from './LoginScreen';

interface OrderItemSummary {
  _id: string;
  productName: string;
  variantName?: string;
  quantity: number;
  lineTotal: number;
  specialInstructions?: string;
}

interface StaffOrder {
  _id: string;
  orderNumber: string;
  seatCodeSnapshot: string;
  screenNameSnapshot: string;
  movieTitleSnapshot: string;
  showTimeSnapshot: string;
  totalAmount: number;
  paymentMethod: 'online' | 'cod';
  paymentStatus: string;
  status: string;
  createdAt: string;
  customerId?: { fullName?: string; mobileNumber?: string };
  items: OrderItemSummary[];
}

interface StaffQueueScreenProps {
  staff: StaffProfile;
  socket: Socket | null;
  onLogout: () => void;
}

const STAGE_STEPS = [
  { key: 'accepted', label: 'Accepted' },
  { key: 'preparing', label: 'Preparing' },
  { key: 'ready', label: 'Ready' },
  { key: 'out_for_delivery', label: 'On Way' },
  { key: 'delivered', label: 'Delivered' },
];

const NEXT_STAGE_MAP: Record<
  string,
  { nextStatus: string; buttonLabel: string; color: string }
> = {
  placed: { nextStatus: 'accepted', buttonLabel: 'Accept Order #1', color: '#C81E2B' },
  received: { nextStatus: 'accepted', buttonLabel: 'Accept Order #1', color: '#C81E2B' },
  accepted: { nextStatus: 'preparing', buttonLabel: 'Start Preparing', color: '#0284C7' },
  preparing: { nextStatus: 'ready', buttonLabel: 'Mark Ready for Pickup', color: '#059669' },
  ready: { nextStatus: 'out_for_delivery', buttonLabel: 'Out for Seat Delivery', color: '#D97706' },
  out_for_delivery: { nextStatus: 'delivered', buttonLabel: 'Mark Delivered & Complete', color: '#16A34A' },
};

export function StaffQueueScreen({ staff, socket, onLogout }: StaffQueueScreenProps) {
  const [orders, setOrders] = useState<StaffOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [tab, setTab] = useState<'queue' | 'completed' | 'sos' | 'stock' | 'team' | 'my_info'>('queue');
  const [sosAlerts, setSosAlerts] = useState<any[]>([]);
  const [sosUpdatingId, setSosUpdatingId] = useState<string | null>(null);
  const [sosNow, setSosNow] = useState(Date.now());
  const sosTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [kitchenStocks, setKitchenStocks] = useState<any[]>([]);
  const [teamStaff, setTeamStaff] = useState<any[]>([]);
  const [mySummary, setMySummary] = useState<{ staff?: any; attendance?: any[]; todayAttendance?: any; notifications?: any[] } | null>(null);
  const [todayStatus, setTodayStatus] = useState<string>('');
  const [deliveryOtpInput, setDeliveryOtpInput] = useState('');
  const [overlayAllowed, setOverlayAllowed] = useState(true);
  const [imsOnline, setImsOnline] = useState(true);
  const [feedbackSummary, setFeedbackSummary] = useState<{ avgRating: number; count: number; feedbacks: any[] } | null>(null);
  const [liveBanner, setLiveBanner] = useState<{ title: string; body: string; isSos?: boolean } | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);
  const [queueFilter, setQueueFilter] = useState<'all' | 'my_stage'>('all');
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);

  const role = staff.staffRole.toLowerCase();
  const isManager = role === 'manager';
  const isKitchen = role === 'kitchen';
  const isDelivery = role === 'delivery';

  const fetchRoleExtras = useCallback(async () => {
    const reqs: Promise<any>[] = [
      api.get('/partner/staff/my-summary'),
      api.get('/partner/sos-alerts'),
    ];
    if (isManager) {
      reqs.push(api.get('/partner/staff'));
      reqs.push(api.get('/partner/feedbacks'));
    }
    if (isManager || isKitchen) reqs.push(api.get('/partner/kitchen-stocks'));
    const results = await Promise.allSettled(reqs);
    const r0 = results[0];
    if (r0?.status === 'fulfilled') {
      const sData = r0.value.data?.data || null;
      setMySummary(sData);
      if (sData?.todayAttendance?.status) setTodayStatus(sData.todayAttendance.status);
    }
    const rSos = results[1];
    if (rSos?.status === 'fulfilled') {
      setSosAlerts(rSos.value.data?.data || []);
    }
    let idx = 2;
    if (isManager) {
      const rTeam = results[idx];
      if (rTeam?.status === 'fulfilled') setTeamStaff(rTeam.value.data?.data || []);
      idx += 1;
      const rFb = results[idx];
      if (rFb?.status === 'fulfilled') setFeedbackSummary(rFb.value.data?.data || null);
      idx += 1;
    }
    if (isManager || isKitchen) {
      const rStock = results[idx];
      if (rStock?.status === 'fulfilled') setKitchenStocks(rStock.value.data?.data || []);
    }
  }, [isManager, isKitchen]);

  const fetchOrders = useCallback(async () => {
    try {
      const res = await api.get('/partner/orders', { params: { sort: 'asc' } });
      setOrders(res.data?.data || []);
      setApiError(null);
    } catch (err: any) {
      const status = err?.response?.status;
      const msg = err?.response?.data?.error?.message || err?.message || 'Unable to reach server';
      setApiError(`${status ? `HTTP ${status}: ` : ''}${msg}`);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchOrders();
    fetchRoleExtras();
    const poll = setInterval(() => {
      fetchOrders();
      fetchRoleExtras();
    }, 10000);
    return () => clearInterval(poll);
  }, [fetchOrders, fetchRoleExtras]);

  useEffect(() => {
    AsyncStorage.getItem('ims_bubble_online').then((v) => {
      if (v === 'false') setImsOnline(false);
    });
  }, []);

  useEffect(() => {
    if (!socket) return;
    const onOrderEvent = () => {
      try { Vibration.vibrate(250); } catch {}
      fetchOrders();
    };
    const onNotif = (n: { title?: string; body?: string; type?: string }) => {
      if (n?.title) {
        try { Vibration.vibrate(n.type === 'sos_alert' ? [0, 500, 200, 500] : 250); } catch {}
        setLiveBanner({ title: n.title, body: n.body || '', isSos: n.type === 'sos_alert' });
      }
      fetchRoleExtras();
    };
    const onRoleNotif = (payload: { roles?: string[]; title?: string; body?: string; type?: string }) => {
      if (payload?.roles?.includes(role) && payload.title) {
        try { Vibration.vibrate(payload.type === 'sos_alert' ? [0, 500, 200, 500] : 250); } catch {}
        setLiveBanner({ title: payload.title, body: payload.body || '', isSos: payload.type === 'sos_alert' });
        fetchRoleExtras();
      }
    };
    const onSos = (alert: any) => {
      try { Vibration.vibrate([0, 500, 200, 500]); } catch {}
      setLiveBanner({
        title: `🚨 SOS Alert — Seat ${alert?.seatCode || 'Unknown'}`,
        body: `${alert?.customerName || 'Customer'} (${alert?.customerPhone || ''})`,
        isSos: true,
      });
      setTab('sos');
      fetchRoleExtras();
    };
    socket.on('order:created', onOrderEvent);
    socket.on('order:status_updated', onOrderEvent);
    socket.on('notification:new', onNotif);
    socket.on('staff:role_notification', onRoleNotif);
    socket.on('sos:alert', onSos);
    return () => {
      socket.off('order:created', onOrderEvent);
      socket.off('order:status_updated', onOrderEvent);
      socket.off('notification:new', onNotif);
      socket.off('staff:role_notification', onRoleNotif);
      socket.off('sos:alert', onSos);
    };
  }, [socket, fetchOrders, fetchRoleExtras, role, isManager]);

  // Tick every 30s so elapsed-time labels stay current
  useEffect(() => {
    sosTimerRef.current = setInterval(() => setSosNow(Date.now()), 30_000);
    return () => { if (sosTimerRef.current) clearInterval(sosTimerRef.current); };
  }, []);

  const { activeQueue, completedList } = useMemo(() => {
    const allActiveStatuses = ['placed', 'received', 'accepted', 'preparing', 'ready', 'out_for_delivery'];
    const activeStatuses =
      queueFilter === 'my_stage' && isKitchen
        ? ['placed', 'received', 'accepted', 'preparing']
        : queueFilter === 'my_stage' && isDelivery
        ? ['ready', 'out_for_delivery']
        : allActiveStatuses;
    const doneStatuses = ['delivered', 'completed'];
    const queue = orders
      .filter((o) => activeStatuses.includes(o.status))
      .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
    const done = orders
      .filter((o) => doneStatuses.includes(o.status))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    return { activeQueue: queue, completedList: done };
  }, [orders, isKitchen, isDelivery, queueFilter]);

  const selectedIdx = selectedOrderId ? activeQueue.findIndex((o) => o._id === selectedOrderId) : 0;
  const activeOrderIndex = selectedIdx >= 0 ? selectedIdx : 0;
  const currentOrder = activeQueue[activeOrderIndex] || null;
  const otherOrders = activeQueue
    .map((ord, idx) => ({ ord, rank: idx + 1 }))
    .filter(({ ord }) => ord._id !== currentOrder?._id);
  const incomingUnaccepted = activeQueue.filter((o) => o.status === 'placed' || o.status === 'received');

  const advanceOrder = async (order: StaffOrder, nextStatus: string) => {
    if (nextStatus === 'delivered' && deliveryOtpInput.trim().length !== 4) {
      Alert.alert('OTP Required', 'Ask the customer for their 4-digit Delivery OTP and enter it first.');
      return;
    }
    setUpdatingId(order._id);
    try {
      await api.patch(`/partner/orders/${order._id}/status`, {
        status: nextStatus,
        assignedDeliveryStaffId: staff.id,
        deliveryOtp: nextStatus === 'delivered' ? deliveryOtpInput.trim() : undefined,
      });
      if (nextStatus === 'delivered') setDeliveryOtpInput('');
      await fetchOrders();
    } catch (err: any) {
      Alert.alert('Update Failed', err?.response?.data?.error?.message || 'Unable to update order.');
    } finally {
      setUpdatingId(null);
    }
  };

  const activeSosCount = sosAlerts.filter((a) => a.status !== 'resolved').length;

  const elapsedLabel = (createdAt: string) => {
    const diff = Math.floor((sosNow - new Date(createdAt).getTime()) / 60000);
    if (diff < 1) return 'Just now';
    if (diff < 60) return `${diff}m ago`;
    const h = Math.floor(diff / 60);
    return `${h}h ${diff % 60}m ago`;
  };

  const handleSosAction = async (id: string, status: 'acknowledged' | 'resolved') => {
    setSosUpdatingId(id);
    try {
      await api.patch(`/partner/sos-alerts/${id}`, { status });
      await fetchRoleExtras();
    } catch (err: any) {
      Alert.alert('Failed', err?.response?.data?.error?.message || 'Could not update SOS alert.');
    } finally {
      setSosUpdatingId(null);
    }
  };

  const syncFloatingBubble = useCallback(() => {
    if (!imsOnline) {
      NativeModules.FloatingBubble?.stopBubble?.();
      return;
    }
    NativeModules.FloatingBubble?.canDrawOverlays?.()
      .then((ok: boolean) => {
        setOverlayAllowed(ok);
        if (ok) {
          NativeModules.FloatingBubble?.updateCounts?.(activeQueue.length, activeSosCount);
        }
      })
      .catch(() => {});
  }, [activeQueue.length, activeSosCount, imsOnline]);

  const toggleImsOnline = async (nextVal: boolean) => {
    setImsOnline(nextVal);
    await AsyncStorage.setItem('ims_bubble_online', String(nextVal));
    if (!nextVal) {
      NativeModules.FloatingBubble?.stopBubble?.();
    } else {
      const ok = await NativeModules.FloatingBubble?.canDrawOverlays?.().catch(() => false);
      setOverlayAllowed(!!ok);
      if (!ok) {
        NativeModules.FloatingBubble?.requestOverlayPermission?.();
      } else {
        NativeModules.FloatingBubble?.updateCounts?.(activeQueue.length, activeSosCount);
      }
    }
  };

  useEffect(() => {
    syncFloatingBubble();
  }, [syncFloatingBubble]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        syncFloatingBubble();
      }
    });
    return () => sub.remove();
  }, [syncFloatingBubble]);

  const markTodayAttendance = async (status: 'present' | 'half_day' | 'leave') => {
    setTodayStatus(status);
    await api.post('/partner/staff/my-attendance', { status });
    fetchRoleExtras();
  };

  const renderStageStepper = (status: string) => {
    const currentIdx = STAGE_STEPS.findIndex((s) => s.key === status);
    return (
      <View style={styles.stepperRow}>
        {STAGE_STEPS.map((st, idx) => {
          const done = currentIdx >= idx;
          return (
            <View key={st.key} style={styles.stepItem}>
              <View style={[styles.stepDot, done && styles.stepDotActive]} />
              <Text style={[styles.stepLabel, done && styles.stepLabelActive]}>{st.label}</Text>
            </View>
          );
        })}
      </View>
    );
  };

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color="#C81E2B" />
        <Text style={styles.loadingText}>Loading theatre order queue...</Text>
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      {/* Top Header */}
      <View style={styles.header}>
        <View style={{ flex: 1, paddingRight: 8 }}>
          <Text style={styles.headerTitle} numberOfLines={1}>{staff.name}</Text>
          <Text style={styles.headerSub} numberOfLines={1}>
            {staff.staffCode ? `${staff.staffCode} · ` : ''}
            {staff.staffRole.toUpperCase()} · {activeQueue.length} Active
          </Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#0B0C0E', borderRadius: 20, paddingHorizontal: 8, paddingVertical: 2, borderWidth: 1, borderColor: imsOnline ? '#059669' : 'rgba(255,255,255,0.15)' }}>
            <Text style={{ color: imsOnline ? '#10B981' : '#9CA3AF', fontSize: 10, fontWeight: '800', marginRight: 4 }}>
              {imsOnline ? 'ONLINE' : 'OFFLINE'}
            </Text>
            <Switch
              value={imsOnline}
              onValueChange={toggleImsOnline}
              trackColor={{ false: '#374151', true: '#059669' }}
              thumbColor="#FFFFFF"
            />
          </View>
          <TouchableOpacity onPress={onLogout} style={styles.logoutBtn}>
            <Text style={styles.logoutText}>Logout</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Today's Self Attendance Check-in + Floating Bubble Permission */}
      <View style={{ paddingHorizontal: 16, paddingTop: 10, gap: 8 }}>
        <View style={{ backgroundColor: '#14161A', borderRadius: 12, padding: 10, borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
          <Text style={{ color: '#9CA3AF', fontSize: 11, fontWeight: '700' }}>TODAY&apos;S ATTENDANCE:</Text>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {(['present', 'half_day', 'leave'] as const).map((st) => (
              <TouchableOpacity
                key={st}
                onPress={() => markTodayAttendance(st)}
                style={{
                  paddingHorizontal: 10,
                  paddingVertical: 5,
                  borderRadius: 8,
                  backgroundColor: todayStatus === st ? (st === 'present' ? '#059669' : st === 'half_day' ? '#D97706' : '#C81E2B') : '#0B0C0E',
                  borderWidth: 1,
                  borderColor: 'rgba(255,255,255,0.1)',
                }}
              >
                <Text style={{ color: '#FFFFFF', fontSize: 10, fontWeight: '800', textTransform: 'uppercase' }}>
                  {st.replace('_', ' ')}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {!overlayAllowed ? (
          <TouchableOpacity
            onPress={() => NativeModules.FloatingBubble?.requestOverlayPermission?.()}
            style={{ backgroundColor: '#1E293B', borderRadius: 10, padding: 10, borderWidth: 1, borderColor: '#38BDF8' }}
          >
            <Text style={{ color: '#38BDF8', fontSize: 11, fontWeight: '800', textAlign: 'center' }}>
              Enable Floating Bubble (Display Over Other Apps) →
            </Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {/* API Error Banner */}
      {apiError ? (
        <TouchableOpacity
          onPress={() => {
            fetchOrders();
            fetchRoleExtras();
          }}
          style={[styles.incomingBanner, { backgroundColor: '#7F1D1D', borderColor: '#EF4444' }]}
        >
          <Text style={styles.incomingTitle}>Sync Error (Tap to Retry)</Text>
          <Text style={styles.incomingMeta}>{apiError}</Text>
        </TouchableOpacity>
      ) : null}

      {/* Live Role-Based Notification / SOS Banner */}
      {liveBanner ? (
        <TouchableOpacity
          onPress={() => setLiveBanner(null)}
          style={[styles.incomingBanner, liveBanner.isSos && { backgroundColor: '#7F1D1D', borderColor: '#EF4444' }]}
        >
          <Text style={styles.incomingTitle}>{liveBanner.title}</Text>
          <Text style={styles.incomingMeta}>{liveBanner.body} (Tap to dismiss)</Text>
        </TouchableOpacity>
      ) : null}

      {/* Role-based content */}

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              fetchOrders();
              fetchRoleExtras();
            }}
            tintColor="#C81E2B"
          />
        }
      >
        {tab === 'sos' ? (
          <View style={{ gap: 12 }}>
            {/* Summary header */}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {[
                { label: 'Active', color: '#C81E2B', count: sosAlerts.filter(a => a.status === 'active').length },
                { label: 'Acknowledged', color: '#D97706', count: sosAlerts.filter(a => a.status === 'acknowledged').length },
                { label: 'Resolved', color: '#059669', count: sosAlerts.filter(a => a.status === 'resolved').length },
              ].map(s => (
                <View key={s.label} style={{ flex: 1, backgroundColor: '#14161A', borderRadius: 10, padding: 10, alignItems: 'center', borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)' }}>
                  <Text style={{ color: s.color, fontSize: 20, fontWeight: '900' }}>{s.count}</Text>
                  <Text style={{ color: '#9CA3AF', fontSize: 10, fontWeight: '700', marginTop: 2 }}>{s.label.toUpperCase()}</Text>
                </View>
              ))}
            </View>

            {sosAlerts.length === 0 ? (
              <View style={styles.emptyCard}>
                <Text style={{ fontSize: 32, textAlign: 'center', marginBottom: 8 }}>✅</Text>
                <Text style={styles.emptyTitle}>No SOS Alerts</Text>
                <Text style={styles.emptySub}>All clear — no emergency alerts from customers right now.</Text>
              </View>
            ) : (
              sosAlerts.map((a) => {
                const isActive = a.status === 'active';
                const isAcked = a.status === 'acknowledged';
                const isResolved = a.status === 'resolved';
                const isBusy = sosUpdatingId === a._id;

                return (
                  <View
                    key={a._id}
                    style={{
                      backgroundColor: '#14161A',
                      borderRadius: 14,
                      borderWidth: 1.5,
                      borderColor: isActive ? '#C81E2B' : isAcked ? '#D97706' : '#059669',
                      padding: 14,
                      gap: 10,
                    }}
                  >
                    {/* Top row: ref + status badge + elapsed */}
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <Text style={{ fontSize: 20 }}>{isActive ? '🚨' : isAcked ? '👀' : '✅'}</Text>
                        <Text style={{ color: '#F7F3EB', fontWeight: '900', fontSize: 13 }}>{a.alertRef}</Text>
                      </View>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <View style={{
                          paddingHorizontal: 10,
                          paddingVertical: 4,
                          borderRadius: 20,
                          backgroundColor: isActive ? '#C81E2B22' : isAcked ? '#D9770622' : '#05966922',
                        }}>
                          <Text style={{ color: isActive ? '#FCA5A5' : isAcked ? '#FCD34D' : '#6EE7B7', fontSize: 10, fontWeight: '900' }}>
                            {a.status.toUpperCase()}
                          </Text>
                        </View>
                        <Text style={{ color: '#6B7280', fontSize: 11 }}>{elapsedLabel(a.createdAt)}</Text>
                      </View>
                    </View>

                    {/* Seat + Screen */}
                    <View style={{ backgroundColor: '#0B0C0E', borderRadius: 10, padding: 10 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                        <View style={{ backgroundColor: '#C81E2B', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 6, alignItems: 'center' }}>
                          <Text style={{ color: '#FFF', fontSize: 10, fontWeight: '800' }}>SEAT</Text>
                          <Text style={{ color: '#FFF', fontSize: 20, fontWeight: '900', lineHeight: 24 }}>{a.seatCode || '?'}</Text>
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={{ color: '#F7F3EB', fontWeight: '800', fontSize: 13 }}>{a.screenName || 'Screen'}</Text>
                          <Text style={{ color: '#9CA3AF', fontSize: 11, marginTop: 2 }}>{a.theatreName || 'Theatre'}</Text>
                          {a.message ? (
                            <Text style={{ color: '#FCD34D', fontSize: 11, marginTop: 4, fontStyle: 'italic' }}>"{a.message}"</Text>
                          ) : null}
                        </View>
                      </View>
                    </View>

                    {/* Customer info + call button */}
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <View style={{ flex: 1 }}>
                        <Text style={{ color: '#F7F3EB', fontWeight: '700', fontSize: 13 }}>{a.customerName}</Text>
                        <Text style={{ color: '#9CA3AF', fontSize: 12, marginTop: 2 }}>{a.customerPhone}</Text>
                      </View>
                      {a.customerPhone ? (
                        <TouchableOpacity
                          onPress={() => Linking.openURL(`tel:${a.customerPhone}`)}
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 6,
                            backgroundColor: '#059669',
                            paddingHorizontal: 14,
                            paddingVertical: 10,
                            borderRadius: 10,
                          }}
                        >
                          <Text style={{ fontSize: 14 }}>📞</Text>
                          <Text style={{ color: '#FFF', fontWeight: '800', fontSize: 12 }}>Call</Text>
                        </TouchableOpacity>
                      ) : null}
                    </View>

                    {/* Action buttons */}
                    {!isResolved ? (
                      <View style={{ flexDirection: 'row', gap: 8 }}>
                        {isActive ? (
                          <TouchableOpacity
                            disabled={isBusy}
                            onPress={() => handleSosAction(a._id, 'acknowledged')}
                            style={{
                              flex: 1,
                              flexDirection: 'row',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: 6,
                              backgroundColor: '#D97706',
                              paddingVertical: 12,
                              borderRadius: 10,
                              opacity: isBusy ? 0.6 : 1,
                            }}
                          >
                            {isBusy ? (
                              <ActivityIndicator color="#FFF" size="small" />
                            ) : (
                              <>
                                <Text style={{ fontSize: 14 }}>👀</Text>
                                <Text style={{ color: '#FFF', fontWeight: '900', fontSize: 13 }}>Acknowledge</Text>
                              </>
                            )}
                          </TouchableOpacity>
                        ) : null}

                        <TouchableOpacity
                          disabled={isBusy}
                          onPress={() =>
                            Alert.alert(
                              'Mark as Resolved?',
                              `Confirm that the SOS alert for Seat ${a.seatCode || '?'} (${a.customerName}) has been handled.`,
                              [
                                { text: 'Cancel', style: 'cancel' },
                                { text: 'Yes, Resolved ✅', style: 'default', onPress: () => handleSosAction(a._id, 'resolved') },
                              ]
                            )
                          }
                          style={{
                            flex: 1,
                            flexDirection: 'row',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 6,
                            backgroundColor: '#059669',
                            paddingVertical: 12,
                            borderRadius: 10,
                            opacity: isBusy ? 0.6 : 1,
                          }}
                        >
                          {isBusy ? (
                            <ActivityIndicator color="#FFF" size="small" />
                          ) : (
                            <>
                              <Text style={{ fontSize: 14 }}>✅</Text>
                              <Text style={{ color: '#FFF', fontWeight: '900', fontSize: 13 }}>Mark Solved</Text>
                            </>
                          )}
                        </TouchableOpacity>
                      </View>
                    ) : (
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingTop: 4 }}>
                        <Text style={{ fontSize: 14 }}>✅</Text>
                        <Text style={{ color: '#6EE7B7', fontWeight: '800', fontSize: 12 }}>
                          RESOLVED {a.resolvedAt ? `· ${elapsedLabel(a.resolvedAt)}` : ''}
                        </Text>
                      </View>
                    )}
                  </View>
                );
              })
            )}
          </View>
        ) : tab === 'stock' ? (
          <View style={{ gap: 10 }}>
            {kitchenStocks.length === 0 ? (
              <View style={styles.emptyCard}><Text style={styles.emptySub}>No kitchen stocks configured.</Text></View>
            ) : (
              kitchenStocks.map((st) => (
                <View key={st._id} style={styles.queueItemCard}>
                  <Text style={styles.incomingOrderNum}>{st.itemName}</Text>
                  <Text style={styles.incomingMeta}>Available: {st.currentStock} {st.unit}</Text>
                  <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                    <TouchableOpacity
                      onPress={async () => {
                        await api.post(`/partner/kitchen-stocks/${st._id}/adjust`, { action: 'taken', quantity: 1, byName: staff.name });
                        fetchRoleExtras();
                      }}
                      style={styles.acceptMiniBtn}
                    >
                      <Text style={styles.acceptMiniText}>Take 1 {st.unit} (-)</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={async () => {
                        await api.post(`/partner/kitchen-stocks/${st._id}/adjust`, { action: 'added', quantity: 1, byName: staff.name });
                        fetchRoleExtras();
                      }}
                      style={[styles.acceptMiniBtn, { backgroundColor: '#059669' }]}
                    >
                      <Text style={styles.acceptMiniText}>Add 1 (+)</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ))
            )}
          </View>
        ) : tab === 'team' ? (
          <View style={{ gap: 10 }}>
            {teamStaff.length === 0 ? (
              <View style={styles.emptyCard}><Text style={styles.emptySub}>No staff members found.</Text></View>
            ) : (
              teamStaff.map((member) => (
                <View key={member._id} style={styles.queueItemCard}>
                  <Text style={styles.incomingOrderNum}>
                    {member.name} {member.staffCode ? `(${member.staffCode})` : ''}
                  </Text>
                  <Text style={styles.incomingMeta}>
                    {String(member.staffRole || '').toUpperCase()} · {member.phone} · {member.isActive ? 'ACTIVE' : 'INACTIVE'}
                  </Text>
                  <TouchableOpacity
                    onPress={async () => {
                      await api.patch(`/partner/staff/${member._id}`, { isActive: !member.isActive });
                      fetchRoleExtras();
                    }}
                    style={[styles.acceptMiniBtn, { marginTop: 8, alignSelf: 'flex-start', backgroundColor: member.isActive ? '#374151' : '#059669' }]}
                  >
                    <Text style={styles.acceptMiniText}>{member.isActive ? 'Deactivate' : 'Activate'}</Text>
                  </TouchableOpacity>
                </View>
              ))
            )}
            {isManager && feedbackSummary ? (
              <View style={styles.queueItemCard}>
                <Text style={styles.incomingOrderNum}>
                  Customer Delivery Ratings ({feedbackSummary.avgRating}★ · {feedbackSummary.count} reviews)
                </Text>
                {(feedbackSummary.feedbacks || []).slice(0, 5).map((fb: any) => (
                  <Text key={fb._id} style={styles.incomingMeta}>
                    • {fb.orderNumber} (Seat {fb.seatCodeSnapshot}): {fb.deliveryRating}★ {fb.deliveryFeedback ? `— "${fb.deliveryFeedback}"` : ''}
                  </Text>
                ))}
              </View>
            ) : null}
          </View>
        ) : tab === 'my_info' ? (
          <View style={{ gap: 12 }}>
            <View style={styles.queueItemCard}>
              <Text style={styles.incomingOrderNum}>Monthly Salary: ₹{Number(mySummary?.staff?.monthlySalary || 0).toLocaleString('en-IN')}</Text>
              <Text style={styles.incomingMeta}>
                {mySummary?.staff?.lastSalaryPaidAt
                  ? `Last Paid: ₹${mySummary.staff.lastSalaryAmount} on ${new Date(mySummary.staff.lastSalaryPaidAt).toLocaleDateString()}`
                  : 'Salary payment record pending'}
              </Text>
            </View>
            <View style={styles.queueItemCard}>
              <Text style={styles.incomingOrderNum}>Recent Attendance ({mySummary?.attendance?.length || 0} days)</Text>
              {(mySummary?.attendance || []).slice(0, 7).map((att: any) => (
                <Text key={att._id} style={styles.incomingMeta}>{att.date} — {att.status.toUpperCase()}</Text>
              ))}
            </View>
            <View style={styles.queueItemCard}>
              <Text style={styles.incomingOrderNum}>Role Notifications</Text>
              {(mySummary?.notifications || []).slice(0, 8).map((n: any) => (
                <Text key={n._id} style={styles.incomingMeta}>• {n.title}: {n.body}</Text>
              ))}
            </View>
          </View>
        ) : tab === 'queue' ? (
          <>
            {(isKitchen || isDelivery) ? (
              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
                {(['all', 'my_stage'] as const).map((mode) => (
                  <TouchableOpacity
                    key={mode}
                    onPress={() => setQueueFilter(mode)}
                    style={{
                      paddingHorizontal: 12,
                      paddingVertical: 6,
                      borderRadius: 16,
                      backgroundColor: queueFilter === mode ? '#C81E2B' : '#14161A',
                      borderWidth: 1,
                      borderColor: queueFilter === mode ? '#FCA5A5' : 'rgba(255,255,255,0.12)',
                    }}
                  >
                    <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '800' }}>
                      {mode === 'all' ? 'All Theatre Orders' : 'My Stage Only'}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            ) : null}
            {/* Incoming Unaccepted Orders Alert */}
            {incomingUnaccepted.length > 0 && currentOrder && currentOrder.status !== 'placed' && currentOrder.status !== 'received' ? (
              <View style={styles.incomingBanner}>
                <Text style={styles.incomingTitle}>
                  {incomingUnaccepted.length} New Incoming {incomingUnaccepted.length === 1 ? 'Order' : 'Orders'} Waiting
                </Text>
                {incomingUnaccepted.map((inc) => (
                  <View key={inc._id} style={styles.incomingRow}>
                    <View>
                      <Text style={styles.incomingOrderNum}>
                        #{inc.orderNumber} · Seat {inc.seatCodeSnapshot}
                      </Text>
                      <Text style={styles.incomingMeta}>
                        {inc.items.length} items · ₹{inc.totalAmount} ({inc.paymentMethod.toUpperCase()})
                      </Text>
                    </View>
                    <TouchableOpacity
                      disabled={updatingId === inc._id}
                      onPress={() => advanceOrder(inc, 'accepted')}
                      style={styles.acceptMiniBtn}
                    >
                      <Text style={styles.acceptMiniText}>
                        {updatingId === inc._id ? '...' : 'Accept'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                ))}
              </View>
            ) : null}

            {/* Current #1 Active Order */}
            {!currentOrder ? (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyTitle}>All Orders Completed</Text>
                <Text style={styles.emptySub}>
                  No active orders in queue right now. New customer orders will appear here automatically.
                </Text>
              </View>
            ) : (
              <View style={styles.activeCard}>
                <View style={styles.activeTopRow}>
                  <View style={styles.queueNumberBadge}>
                    <Text style={styles.queueNumberText}>ORDER #{activeOrderIndex + 1} · ACTIVE</Text>
                  </View>
                  <View
                    style={[
                      styles.payBadge,
                      currentOrder.paymentMethod === 'cod' ? styles.payCod : styles.payOnline,
                    ]}
                  >
                    <Text style={styles.payBadgeText}>
                      {currentOrder.paymentMethod === 'cod'
                        ? `COD · COLLECT ₹${currentOrder.totalAmount}`
                        : `ONLINE PAID · ₹${currentOrder.totalAmount}`}
                    </Text>
                  </View>
                </View>

                <View style={styles.seatRow}>
                  <View style={styles.seatBox}>
                    <Text style={styles.seatBoxLabel}>SEAT</Text>
                    <Text style={styles.seatBoxCode}>{currentOrder.seatCodeSnapshot}</Text>
                  </View>
                  <View style={styles.orderMetaCol}>
                    <Text style={styles.orderNumberBig}>#{currentOrder.orderNumber}</Text>
                    <Text style={styles.screenText}>
                      {currentOrder.screenNameSnapshot} · {currentOrder.movieTitleSnapshot}
                    </Text>
                    {currentOrder.customerId?.fullName ? (
                      <Text style={styles.customerText}>
                        {currentOrder.customerId.fullName}
                        {currentOrder.customerId.mobileNumber ? ` · ${currentOrder.customerId.mobileNumber}` : ''}
                      </Text>
                    ) : null}
                  </View>
                </View>

                {renderStageStepper(currentOrder.status)}

                <View style={styles.itemsBox}>
                  <Text style={styles.itemsHeader}>Items to Prepare &amp; Deliver</Text>
                  {currentOrder.items.map((it) => (
                    <View key={it._id} style={styles.itemRow}>
                      <Text style={styles.itemQty}>{it.quantity}×</Text>
                      <View style={styles.itemNameCol}>
                        <Text style={styles.itemName}>
                          {it.productName}
                          {it.variantName ? ` (${it.variantName})` : ''}
                        </Text>
                        {it.specialInstructions ? (
                          <Text style={styles.itemNote}>Note: {it.specialInstructions}</Text>
                        ) : null}
                      </View>
                      <Text style={styles.itemPrice}>₹{it.lineTotal}</Text>
                    </View>
                  ))}
                </View>

                {NEXT_STAGE_MAP[currentOrder.status] ? (
                  <View style={{ gap: 8 }}>
                    {currentOrder.status === 'out_for_delivery' ? (
                      <TextInput
                        value={deliveryOtpInput}
                        onChangeText={setDeliveryOtpInput}
                        placeholder="Enter 4-digit Customer Delivery OTP"
                        placeholderTextColor="#9CA3AF"
                        keyboardType="number-pad"
                        maxLength={4}
                        style={{
                          backgroundColor: '#0B0C0E',
                          borderWidth: 1,
                          borderColor: '#C81E2B',
                          borderRadius: 10,
                          paddingHorizontal: 14,
                          paddingVertical: 10,
                          color: '#FFFFFF',
                          fontSize: 15,
                          fontWeight: '800',
                          letterSpacing: 4,
                          textAlign: 'center',
                        }}
                      />
                    ) : null}
                    <TouchableOpacity
                      disabled={updatingId === currentOrder._id}
                      onPress={() => advanceOrder(currentOrder, NEXT_STAGE_MAP[currentOrder.status].nextStatus)}
                      style={[
                        styles.primaryActionBtn,
                        { backgroundColor: NEXT_STAGE_MAP[currentOrder.status].color },
                      ]}
                      activeOpacity={0.85}
                    >
                      {updatingId === currentOrder._id ? (
                        <ActivityIndicator color="#FFFFFF" />
                      ) : (
                        <Text style={styles.primaryActionText}>
                          {currentOrder.status === 'out_for_delivery'
                            ? 'Verify 4-Digit OTP & Complete Delivery'
                            : currentOrder.paymentMethod === 'cod' && currentOrder.status === 'out_for_delivery'
                          ? `Collect ₹${currentOrder.totalAmount} Cash & Deliver`
                          : NEXT_STAGE_MAP[currentOrder.status].buttonLabel}
                      </Text>
                    )}
                  </TouchableOpacity>
                  </View>
                ) : null}
              </View>
            )}

            {/* Other Orders in Queue (Tap any order to open & handle) */}
            {otherOrders.length > 0 ? (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Other Orders in Queue ({otherOrders.length}) · Tap to Open</Text>
                {otherOrders.map(({ ord, rank }) => (
                  <TouchableOpacity
                    key={ord._id}
                    activeOpacity={0.85}
                    onPress={() => {
                      setSelectedOrderId(ord._id);
                      setDeliveryOtpInput('');
                    }}
                    style={styles.queueItemCard}
                  >
                    <View style={styles.queueItemLeft}>
                      <View style={styles.queueRank}>
                        <Text style={styles.queueRankText}>#{rank}</Text>
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.queueOrderNum}>
                          Seat {ord.seatCodeSnapshot} · #{ord.orderNumber}
                        </Text>
                        <Text style={styles.queueMeta}>
                          {ord.items.map((i) => `${i.quantity}× ${i.productName}`).join(', ')}
                        </Text>
                      </View>
                    </View>
                    <View style={styles.queueItemRight}>
                      <Text style={styles.queueStatus}>{ord.status.replace(/_/g, ' ').toUpperCase()}</Text>
                      {(ord.status === 'placed' || ord.status === 'received') && (
                        <TouchableOpacity
                          disabled={updatingId === ord._id}
                          onPress={(e) => {
                            e.stopPropagation();
                            advanceOrder(ord, 'accepted');
                          }}
                          style={styles.acceptMiniBtn}
                        >
                          <Text style={styles.acceptMiniText}>Accept</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  </TouchableOpacity>
                ))}
              </View>
            ) : null}
          </>
        ) : (
          /* Completed Orders */
          <View style={styles.section}>
            {completedList.length === 0 ? (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyTitle}>No Completed Orders Yet</Text>
              </View>
            ) : (
              completedList.map((ord) => (
                <View key={ord._id} style={styles.queueItemCard}>
                  <View>
                    <Text style={styles.queueOrderNum}>
                      Seat {ord.seatCodeSnapshot} · #{ord.orderNumber}
                    </Text>
                    <Text style={styles.queueMeta}>
                      ₹{ord.totalAmount} · {ord.paymentMethod.toUpperCase()} ·{' '}
                      {new Date(ord.createdAt).toLocaleTimeString()}
                    </Text>
                  </View>
                  <Text style={styles.completedBadge}>DELIVERED</Text>
                </View>
              ))
            )}
          </View>
        )}
      </ScrollView>

      {/* Bottom Navigation Bar */}
      <View
        style={{
          flexDirection: 'row',
          backgroundColor: '#14161A',
          borderTopWidth: 1,
          borderTopColor: 'rgba(255,255,255,0.1)',
          paddingVertical: 8,
          paddingHorizontal: 6,
          justifyContent: 'space-around',
          alignItems: 'center',
        }}
      >
        <TouchableOpacity onPress={() => setTab('queue')} style={{ alignItems: 'center', flex: 1 }}>
          <Text style={{ fontSize: 16 }}>🍿</Text>
          <Text style={{ fontSize: 10, fontWeight: '800', color: tab === 'queue' ? '#C81E2B' : '#9CA3AF' }}>
            {isKitchen ? 'Kitchen' : isDelivery ? 'Delivery' : 'Orders'} ({activeQueue.length})
          </Text>
        </TouchableOpacity>

        <TouchableOpacity onPress={() => setTab('sos')} style={{ alignItems: 'center', flex: 1 }}>
          <Text style={{ fontSize: 16 }}>🚨</Text>
          <Text style={{ fontSize: 10, fontWeight: '800', color: tab === 'sos' ? '#C81E2B' : activeSosCount > 0 ? '#FCA5A5' : '#9CA3AF' }}>
            SOS ({activeSosCount})
          </Text>
        </TouchableOpacity>

        {isManager || isKitchen ? (
          <TouchableOpacity onPress={() => setTab('stock')} style={{ alignItems: 'center', flex: 1 }}>
            <Text style={{ fontSize: 16 }}>📦</Text>
            <Text style={{ fontSize: 10, fontWeight: '800', color: tab === 'stock' ? '#C81E2B' : '#9CA3AF' }}>
              Stock
            </Text>
          </TouchableOpacity>
        ) : null}

        {isManager ? (
          <TouchableOpacity onPress={() => setTab('team')} style={{ alignItems: 'center', flex: 1 }}>
            <Text style={{ fontSize: 16 }}>👥</Text>
            <Text style={{ fontSize: 10, fontWeight: '800', color: tab === 'team' ? '#C81E2B' : '#9CA3AF' }}>
              Team
            </Text>
          </TouchableOpacity>
        ) : null}

        <TouchableOpacity onPress={() => setTab('completed')} style={{ alignItems: 'center', flex: 1 }}>
          <Text style={{ fontSize: 16 }}>✅</Text>
          <Text style={{ fontSize: 10, fontWeight: '800', color: tab === 'completed' ? '#C81E2B' : '#9CA3AF' }}>
            Done
          </Text>
        </TouchableOpacity>

        <TouchableOpacity onPress={() => setTab('my_info')} style={{ alignItems: 'center', flex: 1 }}>
          <Text style={{ fontSize: 16 }}>💰</Text>
          <Text style={{ fontSize: 10, fontWeight: '800', color: tab === 'my_info' ? '#C81E2B' : '#9CA3AF' }}>
            Salary
          </Text>
        </TouchableOpacity>
      </View>

      {/* In-App Rapido-Style Floating Status Pill */}
      {(activeQueue.length > 0 || activeSosCount > 0) ? (
        <TouchableOpacity
          onPress={() => setTab(activeSosCount > 0 ? 'sos' : 'queue')}
          style={{
            position: 'absolute',
            right: 16,
            bottom: 70,
            backgroundColor: activeSosCount > 0 ? '#C81E2B' : '#14161A',
            borderWidth: 2,
            borderColor: activeSosCount > 0 ? '#FCA5A5' : '#C81E2B',
            borderRadius: 28,
            paddingHorizontal: 16,
            paddingVertical: 10,
            elevation: 8,
          }}
        >
          <Text style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '900' }}>
            🍿 {activeQueue.length} Orders{isManager && activeSosCount > 0 ? `  •  🚨 SOS: ${activeSosCount}` : ''}
          </Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#0B0C0E' },
  centered: { flex: 1, backgroundColor: '#0B0C0E', justifyContent: 'center', alignItems: 'center' },
  loadingText: { color: '#8B909A', marginTop: 10, fontSize: 13 },
  header: {
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 12,
    backgroundColor: '#14161A',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.08)',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  headerTitle: { color: '#F7F3EB', fontSize: 18, fontWeight: '800' },
  headerSub: { color: '#8B909A', fontSize: 12, marginTop: 2 },
  logoutBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  logoutText: { color: '#F7F3EB', fontSize: 12, fontWeight: '700' },
  tabRow: {
    flexDirection: 'row',
    padding: 12,
    gap: 8,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#14161A',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  tabBtnActive: {
    backgroundColor: '#C81E2B',
    borderColor: '#C81E2B',
  },
  tabText: { color: '#8B909A', fontSize: 13, fontWeight: '700' },
  tabTextActive: { color: '#FFFFFF' },
  scrollContent: { padding: 14, paddingBottom: 32, gap: 14 },
  incomingBanner: {
    backgroundColor: '#1F1012',
    borderColor: '#C81E2B',
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
    gap: 10,
  },
  incomingTitle: { color: '#FCA5A5', fontSize: 12, fontWeight: '800', textTransform: 'uppercase' },
  incomingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.08)',
    paddingTop: 8,
  },
  incomingOrderNum: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  incomingMeta: { color: '#8B909A', fontSize: 11, marginTop: 2 },
  acceptMiniBtn: {
    backgroundColor: '#C81E2B',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 8,
  },
  acceptMiniText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  activeCard: {
    backgroundColor: '#14161A',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1.5,
    borderColor: '#C81E2B',
    gap: 14,
  },
  activeTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  queueNumberBadge: {
    backgroundColor: 'rgba(200,30,43,0.2)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  queueNumberText: { color: '#F87171', fontSize: 11, fontWeight: '800' },
  payBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  payCod: { backgroundColor: 'rgba(245,158,11,0.2)' },
  payOnline: { backgroundColor: 'rgba(16,185,129,0.2)' },
  payBadgeText: { color: '#F7F3EB', fontSize: 11, fontWeight: '800' },
  seatRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  seatBox: {
    width: 68,
    height: 68,
    borderRadius: 14,
    backgroundColor: '#C81E2B',
    justifyContent: 'center',
    alignItems: 'center',
  },
  seatBoxLabel: { color: 'rgba(255,255,255,0.8)', fontSize: 10, fontWeight: '700' },
  seatBoxCode: { color: '#FFFFFF', fontSize: 24, fontWeight: '900' },
  orderMetaCol: { flex: 1, gap: 2 },
  orderNumberBig: { color: '#F7F3EB', fontSize: 17, fontWeight: '800' },
  screenText: { color: '#8B909A', fontSize: 12 },
  customerText: { color: '#CBD5E1', fontSize: 12, marginTop: 2 },
  stepperRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: '#0B0C0E',
    borderRadius: 12,
    padding: 10,
  },
  stepItem: { alignItems: 'center', gap: 4, flex: 1 },
  stepDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#2D3139' },
  stepDotActive: { backgroundColor: '#10B981' },
  stepLabel: { color: '#6E737D', fontSize: 10, fontWeight: '600' },
  stepLabelActive: { color: '#34D399', fontWeight: '800' },
  itemsBox: {
    backgroundColor: '#0B0C0E',
    borderRadius: 12,
    padding: 12,
    gap: 8,
  },
  itemsHeader: { color: '#8B909A', fontSize: 11, fontWeight: '700', textTransform: 'uppercase' },
  itemRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  itemQty: { color: '#F87171', fontSize: 14, fontWeight: '800', width: 26 },
  itemNameCol: { flex: 1 },
  itemName: { color: '#F7F3EB', fontSize: 14, fontWeight: '600' },
  itemNote: { color: '#FBBF24', fontSize: 11, marginTop: 2 },
  itemPrice: { color: '#8B909A', fontSize: 13, fontWeight: '600' },
  primaryActionBtn: {
    borderRadius: 12,
    paddingVertical: 15,
    alignItems: 'center',
  },
  primaryActionText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  section: { gap: 10 },
  sectionTitle: { color: '#8B909A', fontSize: 12, fontWeight: '800', textTransform: 'uppercase' },
  queueItemCard: {
    backgroundColor: '#14161A',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },
  queueItemLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  queueRank: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.08)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  queueRankText: { color: '#F7F3EB', fontSize: 12, fontWeight: '800' },
  queueOrderNum: { color: '#F7F3EB', fontSize: 14, fontWeight: '700' },
  queueMeta: { color: '#8B909A', fontSize: 11, marginTop: 2 },
  queueItemRight: { alignItems: 'flex-end', gap: 6 },
  queueStatus: { color: '#38BDF8', fontSize: 10, fontWeight: '800' },
  completedBadge: { color: '#34D399', fontSize: 11, fontWeight: '800' },
  emptyCard: {
    backgroundColor: '#14161A',
    borderRadius: 16,
    padding: 28,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  emptyTitle: { color: '#F7F3EB', fontSize: 16, fontWeight: '800' },
  emptySub: { color: '#8B909A', fontSize: 12, textAlign: 'center', marginTop: 6 },
});
