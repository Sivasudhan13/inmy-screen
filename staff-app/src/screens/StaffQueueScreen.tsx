import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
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
  const [tab, setTab] = useState<'queue' | 'completed'>('queue');

  const fetchOrders = useCallback(async () => {
    try {
      const res = await api.get('/partner/orders', { params: { sort: 'asc' } });
      setOrders(res.data?.data || []);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);

  useEffect(() => {
    if (!socket) return;
    const onOrderEvent = () => {
      fetchOrders();
    };
    socket.on('order:created', onOrderEvent);
    socket.on('order:status_updated', onOrderEvent);
    return () => {
      socket.off('order:created', onOrderEvent);
      socket.off('order:status_updated', onOrderEvent);
    };
  }, [socket, fetchOrders]);

  const { activeQueue, completedList } = useMemo(() => {
    const activeStatuses = ['placed', 'received', 'accepted', 'preparing', 'ready', 'out_for_delivery'];
    const doneStatuses = ['delivered', 'completed'];
    const queue = orders
      .filter((o) => activeStatuses.includes(o.status))
      .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
    const done = orders
      .filter((o) => doneStatuses.includes(o.status))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    return { activeQueue: queue, completedList: done };
  }, [orders]);

  const currentOrder = activeQueue[0] || null;
  const upcomingOrders = activeQueue.slice(1);
  const incomingUnaccepted = activeQueue.filter((o) => o.status === 'placed' || o.status === 'received');

  const advanceOrder = async (order: StaffOrder, nextStatus: string) => {
    setUpdatingId(order._id);
    try {
      await api.patch(`/partner/orders/${order._id}/status`, {
        status: nextStatus,
        assignedDeliveryStaffId: staff.id,
      });
      await fetchOrders();
    } finally {
      setUpdatingId(null);
    }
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
        <View>
          <Text style={styles.headerTitle}>{staff.name}</Text>
          <Text style={styles.headerSub}>
            {staff.staffCode ? `${staff.staffCode} · ` : ''}
            {staff.staffRole.toUpperCase()} · {activeQueue.length} Active in Queue
          </Text>
        </View>
        <TouchableOpacity onPress={onLogout} style={styles.logoutBtn}>
          <Text style={styles.logoutText}>Logout</Text>
        </TouchableOpacity>
      </View>

      {/* Tabs */}
      <View style={styles.tabRow}>
        <TouchableOpacity
          onPress={() => setTab('queue')}
          style={[styles.tabBtn, tab === 'queue' && styles.tabBtnActive]}
        >
          <Text style={[styles.tabText, tab === 'queue' && styles.tabTextActive]}>
            Order Queue ({activeQueue.length})
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => setTab('completed')}
          style={[styles.tabBtn, tab === 'completed' && styles.tabBtnActive]}
        >
          <Text style={[styles.tabText, tab === 'completed' && styles.tabTextActive]}>
            Completed ({completedList.length})
          </Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              fetchOrders();
            }}
            tintColor="#C81E2B"
          />
        }
      >
        {tab === 'queue' ? (
          <>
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
                    <Text style={styles.queueNumberText}>ORDER #1 · ACTIVE</Text>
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
                        {currentOrder.paymentMethod === 'cod' && currentOrder.status === 'out_for_delivery'
                          ? `Collect ₹${currentOrder.totalAmount} Cash & Deliver`
                          : NEXT_STAGE_MAP[currentOrder.status].buttonLabel}
                      </Text>
                    )}
                  </TouchableOpacity>
                ) : null}
              </View>
            )}

            {/* Next in Queue (#2, #3, ...) */}
            {upcomingOrders.length > 0 ? (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Next in Queue ({upcomingOrders.length})</Text>
                {upcomingOrders.map((ord, idx) => (
                  <View key={ord._id} style={styles.queueItemCard}>
                    <View style={styles.queueItemLeft}>
                      <View style={styles.queueRank}>
                        <Text style={styles.queueRankText}>#{idx + 2}</Text>
                      </View>
                      <View>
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
                          onPress={() => advanceOrder(ord, 'accepted')}
                          style={styles.acceptMiniBtn}
                        >
                          <Text style={styles.acceptMiniText}>Accept</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  </View>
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
