import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, FlatList } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { COLORS } from '../config/theme';
import { useAuth } from '../context/AuthContext';
import { api } from '../config/api';

interface RecentOrder {
  _id: string;
  orderNumber: string;
  theatreNameSnapshot: string;
  seatCodeSnapshot: string;
  totalAmount: number;
  status: string;
}

export function HomeScreen() {
  const nav = useNavigation<any>();
  const { user } = useAuth();
  const [recentOrders, setRecentOrders] = useState<RecentOrder[]>([]);

  useEffect(() => {
    api
      .get('/orders/my')
      .then((res) => setRecentOrders((res.data.data || []).slice(0, 3)))
      .catch(() => {});
  }, []);

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View>
          <Text style={styles.welcome}>Welcome back,</Text>
          <Text style={styles.userName}>{user?.fullName || 'Movie Lover'}</Text>
        </View>
        <View style={styles.headerActions}>
          <TouchableOpacity style={styles.pillBtn} onPress={() => nav.navigate('Notifications')}>
            <Text style={styles.pillText}>Alerts</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.pillBtn} onPress={() => nav.navigate('Profile')}>
            <Text style={styles.pillText}>Profile</Text>
          </TouchableOpacity>
        </View>
      </View>

      <TouchableOpacity style={styles.adBanner} onPress={() => nav.navigate('ScreenAdvertising')}>
        <Text style={styles.adBannerBadge}>TAMIL NADU THEATRE SCREEN ADS</Text>
        <Text style={styles.adBannerTitle}>Advertise Your Business on Big Screens →</Text>
        <Text style={styles.adBannerSub}>10s–60s video ads • From ₹2,500/week (~₹89/show avg)</Text>
      </TouchableOpacity>

      <TouchableOpacity style={styles.scanCta} onPress={() => nav.navigate('QrScanner')}>
        <Text style={styles.scanCtaBadge}>THEATRE SEAT ORDERING</Text>
        <Text style={styles.scanCtaTitle}>SCAN YOUR SEAT QR</Text>
        <Text style={styles.scanCtaSub}>Point your camera at the QR label on your theatre seat</Text>
      </TouchableOpacity>

      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Recent Orders</Text>
        <TouchableOpacity onPress={() => nav.navigate('OrderHistory')}>
          <Text style={styles.linkText}>Order History →</Text>
        </TouchableOpacity>
      </View>

      <FlatList
        data={recentOrders}
        keyExtractor={(item) => item._id}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Text style={styles.emptyText}>No recent orders. Scan your seat QR to order snacks!</Text>
          </View>
        }
        renderItem={({ item }) => (
          <TouchableOpacity
            style={styles.orderCard}
            onPress={() => nav.navigate('OrderTracking', { orderId: item._id })}
          >
            <View>
              <Text style={styles.orderNum}>{item.orderNumber}</Text>
              <Text style={styles.orderMeta}>
                {item.theatreNameSnapshot} • Seat {item.seatCodeSnapshot}
              </Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={styles.orderAmt}>₹{item.totalAmount}</Text>
              <Text style={styles.orderStatus}>{item.status.toUpperCase()}</Text>
            </View>
          </TouchableOpacity>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.black, padding: 20 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 },
  welcome: { color: COLORS.muted, fontSize: 13 },
  userName: { color: COLORS.cream, fontSize: 22, fontWeight: '800' },
  headerActions: { flexDirection: 'row', gap: 8 },
  pillBtn: { backgroundColor: COLORS.charcoal, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20, borderWidth: 1, borderColor: COLORS.border },
  pillText: { color: COLORS.cream, fontSize: 12, fontWeight: '600' },
  adBanner: {
    backgroundColor: COLORS.charcoal,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(229,57,53,0.45)',
    marginBottom: 14,
  },
  adBannerBadge: { color: COLORS.red, fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  adBannerTitle: { color: COLORS.cream, fontSize: 14, fontWeight: '800', marginTop: 3 },
  adBannerSub: { color: COLORS.muted, fontSize: 11, marginTop: 2 },
  scanCta: {
    backgroundColor: COLORS.red,
    borderRadius: 20,
    padding: 26,
    alignItems: 'center',
    marginBottom: 28,
  },
  scanCtaBadge: { color: 'rgba(255,255,255,0.8)', fontSize: 11, fontWeight: '700', letterSpacing: 1.5, marginBottom: 6 },
  scanCtaTitle: { color: '#FFF', fontSize: 22, fontWeight: '900', letterSpacing: 0.8 },
  scanCtaSub: { color: 'rgba(255,255,255,0.85)', fontSize: 12, marginTop: 6, textAlign: 'center' },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  sectionTitle: { color: COLORS.cream, fontSize: 16, fontWeight: '700' },
  linkText: { color: COLORS.red, fontSize: 13, fontWeight: '600' },
  emptyBox: { backgroundColor: COLORS.charcoal, borderRadius: 14, padding: 20, borderWidth: 1, borderColor: COLORS.border },
  emptyText: { color: COLORS.muted, fontSize: 13, textAlign: 'center' },
  orderCard: {
    backgroundColor: COLORS.charcoal,
    borderRadius: 14,
    padding: 16,
    marginBottom: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  orderNum: { color: COLORS.cream, fontWeight: '700', fontSize: 14 },
  orderMeta: { color: COLORS.muted, fontSize: 12, marginTop: 4 },
  orderAmt: { color: COLORS.cream, fontWeight: '800', fontSize: 15 },
  orderStatus: { color: COLORS.amber, fontSize: 11, fontWeight: '700', marginTop: 4 },
});
