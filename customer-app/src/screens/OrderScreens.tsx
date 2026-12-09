import React, { useEffect, useState } from 'react';
import { View, Text, FlatList, TouchableOpacity, StyleSheet } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { COLORS } from '../config/theme';
import { api } from '../config/api';
import { useAuth } from '../context/AuthContext';

const ORDER_STEPS = ['placed', 'received', 'accepted', 'preparing', 'ready', 'out_for_delivery', 'delivered'];

export function OrderTrackingScreen() {
  const route = useRoute<any>();
  const { orderId } = route.params;
  const { socket } = useAuth();
  const [order, setOrder] = useState<any>(null);

  const loadOrder = () => {
    api.get(`/orders/${orderId}`).then((res) => setOrder(res.data.data.order));
  };

  useEffect(() => {
    loadOrder();
    if (socket) {
      socket.emit('join:order', orderId);
      socket.on('order:status_updated', (updated: any) => {
        if (updated._id === orderId) setOrder(updated);
      });
    }
    return () => {
      socket?.off('order:status_updated');
    };
  }, [orderId, socket]);

  if (!order) return <View style={styles.container}><Text style={styles.muted}>Loading order...</Text></View>;

  const currentIdx = ORDER_STEPS.indexOf(order.status);

  return (
    <View style={styles.container}>
      <Text style={styles.title}>{order.orderNumber}</Text>
      <Text style={styles.muted}>
        {order.theatreNameSnapshot} • {order.screenNameSnapshot} • Seat {order.seatCodeSnapshot}
      </Text>
      {order.etaMinutes ? <Text style={styles.eta}>Estimated Delivery: {order.etaMinutes} mins</Text> : null}

      <View style={styles.card}>
        {ORDER_STEPS.map((step, idx) => {
          const active = idx <= currentIdx;
          return (
            <View key={step} style={styles.stepRow}>
              <View style={[styles.dot, active && { backgroundColor: COLORS.green }]} />
              <Text style={[styles.stepText, active && { color: COLORS.cream, fontWeight: '700' }]}>
                {step.replace(/_/g, ' ').toUpperCase()}
              </Text>
            </View>
          );
        })}
      </View>

      <View style={styles.card}>
        <Text style={styles.subTitle}>Digital Bill Summary</Text>
        <Text style={styles.muted}>
          Food Price: ₹{Number(order.subtotal || 0).toFixed(2)} | Convenience Fee: ₹{Number(order.convenienceFee ?? order.platformFee ?? 0).toFixed(2)} | GST: ₹{Number(order.taxAmount || 0).toFixed(2)}
        </Text>
        <Text style={[styles.title, { fontSize: 18, marginTop: 6 }]}>Total Payable: ₹{Number(order.totalAmount || 0).toFixed(2)}</Text>
      </View>
    </View>
  );
}

export function OrderHistoryScreen() {
  const nav = useNavigation<any>();
  const [orders, setOrders] = useState<any[]>([]);

  useEffect(() => {
    api.get('/orders/my').then((res) => setOrders(res.data.data));
  }, []);

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Order History</Text>
      <FlatList
        data={orders}
        keyExtractor={(o) => o._id}
        renderItem={({ item }) => (
          <TouchableOpacity style={styles.card} onPress={() => nav.navigate('OrderTracking', { orderId: item._id })}>
            <Text style={styles.subTitle}>{item.orderNumber} — ₹{item.totalAmount}</Text>
            <Text style={styles.muted}>{item.theatreNameSnapshot} • Seat {item.seatCodeSnapshot} • {item.status.toUpperCase()}</Text>
          </TouchableOpacity>
        )}
      />
    </View>
  );
}

export function NotificationsScreen() {
  const [items, setItems] = useState<any[]>([]);

  useEffect(() => {
    api.get('/notifications').then((res) => setItems(res.data.data));
  }, []);

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Notifications</Text>
      <FlatList
        data={items}
        keyExtractor={(n) => n._id}
        ListEmptyComponent={<Text style={styles.muted}>No notifications yet.</Text>}
        renderItem={({ item }) => (
          <View style={styles.card}>
            <Text style={styles.subTitle}>{item.title}</Text>
            <Text style={styles.muted}>{item.body}</Text>
          </View>
        )}
      />
    </View>
  );
}

export function ProfileScreen() {
  const { user, logout } = useAuth();
  return (
    <View style={styles.container}>
      <Text style={styles.title}>Profile</Text>
      <View style={styles.card}>
        <Text style={styles.subTitle}>{user?.fullName}</Text>
        <Text style={styles.muted}>{user?.email}</Text>
        <Text style={styles.muted}>{user?.mobileNumber}</Text>
      </View>
      <TouchableOpacity style={styles.logoutBtn} onPress={logout}>
        <Text style={{ color: '#FFF', fontWeight: '700' }}>Sign Out</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.black, padding: 20 },
  title: { color: COLORS.cream, fontSize: 22, fontWeight: '800', marginBottom: 8 },
  subTitle: { color: COLORS.cream, fontSize: 15, fontWeight: '700', marginBottom: 4 },
  muted: { color: COLORS.muted, fontSize: 13 },
  eta: { color: COLORS.amber, fontSize: 14, fontWeight: '700', marginTop: 6 },
  card: { backgroundColor: COLORS.charcoal, borderRadius: 14, padding: 16, marginTop: 14, borderWidth: 1, borderColor: COLORS.border },
  stepRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  dot: { width: 12, height: 12, borderRadius: 6, backgroundColor: COLORS.muted },
  stepText: { color: COLORS.muted, fontSize: 13 },
  logoutBtn: { backgroundColor: COLORS.red, borderRadius: 12, padding: 15, alignItems: 'center', marginTop: 24 },
});
