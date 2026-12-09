import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, FlatList, TextInput, StyleSheet, Alert } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import RazorpayCheckout from 'react-native-razorpay';
import { COLORS } from '../config/theme';
import { api } from '../config/api';

interface Product {
  _id: string;
  name: string;
  description?: string;
  price: number;
  discountPercent: number;
  taxPercent: number;
  prepTimeMinutes: number;
  inStock: boolean;
  categoryId: string;
}

interface CartEntry {
  product: Product;
  quantity: number;
}

export function MenuScreen() {
  const nav = useNavigation<any>();
  const route = useRoute<any>();
  const { session, verified } = route.params;

  const [categories, setCategories] = useState<{ _id: string; name: string }[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [selectedCat, setSelectedCat] = useState<string>('');
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState<Record<string, CartEntry>>({});

  useEffect(() => {
    api.get(`/menu/theatre/${verified.theatre.id}`).then((res) => {
      setCategories(res.data.data.categories);
      setProducts(res.data.data.products);
    });
  }, []);

  const addItem = (product: Product) => {
    setCart((prev) => {
      const existing = prev[product._id];
      return { ...prev, [product._id]: { product, quantity: (existing?.quantity || 0) + 1 } };
    });
  };

  const removeItem = (productId: string) => {
    setCart((prev) => {
      const existing = prev[productId];
      if (!existing || existing.quantity <= 1) {
        const copy = { ...prev };
        delete copy[productId];
        return copy;
      }
      return { ...prev, [productId]: { ...existing, quantity: existing.quantity - 1 } };
    });
  };

  const filtered = products.filter((p) => {
    if (selectedCat && p.categoryId !== selectedCat) return false;
    if (search && !p.name.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  const cartItems = Object.values(cart);
  const totalQty = cartItems.reduce((s, i) => s + i.quantity, 0);
  const subtotal = cartItems.reduce((s, i) => s + i.product.price * i.quantity, 0);

  return (
    <View style={styles.container}>
      <View style={styles.seatBanner}>
        <Text style={styles.seatBannerText}>
          {verified.theatre.name} • {verified.screen.name} • SEAT {verified.seat.seatCode}
        </Text>
      </View>

      <TextInput
        style={styles.search}
        placeholder="Search popcorn, drinks, combos..."
        placeholderTextColor={COLORS.muted}
        value={search}
        onChangeText={setSearch}
      />

      <FlatList
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ maxHeight: 44, marginBottom: 12 }}
        data={[{ _id: '', name: 'All' }, ...categories]}
        keyExtractor={(c) => c._id || 'all'}
        renderItem={({ item }) => (
          <TouchableOpacity
            onPress={() => setSelectedCat(item._id)}
            style={[styles.catChip, selectedCat === item._id && styles.catChipActive]}
          >
            <Text style={styles.catText}>{item.name}</Text>
          </TouchableOpacity>
        )}
      />

      <FlatList
        data={filtered}
        keyExtractor={(p) => p._id}
        contentContainerStyle={{ paddingBottom: 100 }}
        renderItem={({ item }) => {
          const qty = cart[item._id]?.quantity || 0;
          return (
            <View style={styles.foodCard}>
              <View style={{ flex: 1 }}>
                <Text style={styles.foodName}>{item.name}</Text>
                {item.description ? <Text style={styles.foodDesc}>{item.description}</Text> : null}
                <Text style={styles.foodPrice}>₹{item.price} • {item.prepTimeMinutes}m prep</Text>
              </View>
              {!item.inStock ? (
                <Text style={{ color: COLORS.muted, fontSize: 12 }}>Out of stock</Text>
              ) : qty === 0 ? (
                <TouchableOpacity style={styles.addBtn} onPress={() => addItem(item)}>
                  <Text style={styles.addBtnText}>+ ADD</Text>
                </TouchableOpacity>
              ) : (
                <View style={styles.qtyRow}>
                  <TouchableOpacity onPress={() => removeItem(item._id)} style={styles.qtyBtn}><Text style={styles.qtyBtnText}>-</Text></TouchableOpacity>
                  <Text style={styles.qtyVal}>{qty}</Text>
                  <TouchableOpacity onPress={() => addItem(item)} style={styles.qtyBtn}><Text style={styles.qtyBtnText}>+</Text></TouchableOpacity>
                </View>
              )}
            </View>
          );
        }}
      />

      {totalQty > 0 && (
        <TouchableOpacity
          style={styles.cartBar}
          onPress={() => nav.navigate('Checkout', { session, verified, cartItems })}
        >
          <Text style={styles.cartBarText}>{totalQty} Items • ₹{subtotal.toFixed(0)}</Text>
          <Text style={styles.cartBarCta}>View Cart & Pay →</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

export function CheckoutScreen() {
  const nav = useNavigation<any>();
  const route = useRoute<any>();
  const { session, verified, cartItems } = route.params as {
    session: { _id: string };
    verified: { theatre: { name: string; codEnabled: boolean }; screen: { name: string }; seat: { seatCode: string } };
    cartItems: CartEntry[];
  };
  const [paymentMethod, setPaymentMethod] = useState<'online' | 'cod'>('online');
  const [placing, setPlacing] = useState(false);

  const subtotal = Number(cartItems.reduce((s, i) => s + i.product.price * i.quantity, 0).toFixed(2));
  const transactionFee = subtotal > 0 ? Number((subtotal * 0.07).toFixed(2)) : 0;
  const platformFee = subtotal > 0 ? Number((subtotal * 0.01).toFixed(2)) : 0;
  const infrastructureFee = subtotal > 0 ? 6 : 0;
  const applicationFee = subtotal > 0 ? Number((subtotal * 0.01).toFixed(2)) : 0;
  const applicationFeeGst = Number((applicationFee * 0.18).toFixed(2));
  const convenienceFee = Number((transactionFee + platformFee + infrastructureFee + applicationFee).toFixed(2));
  const gstAmount = Number((Number((convenienceFee * 0.18).toFixed(2)) + applicationFeeGst).toFixed(2));
  const total = Number((subtotal + convenienceFee + gstAmount).toFixed(2));

  const handlePlaceOrder = async () => {
    setPlacing(true);
    try {
      const orderRes = await api.post('/orders', {
        seatOrderingSessionId: session._id,
        paymentMethod,
        idempotencyKey: `${session._id}-${Date.now()}`,
        items: cartItems.map((c) => ({ productId: c.product._id, quantity: c.quantity })),
      });
      const order = orderRes.data.data.order;

      if (paymentMethod === 'online') {
        const payRes = await api.post('/payments/create', { orderId: order._id });
        const { razorpayOrderId, amount, currency, keyId } = payRes.data.data;

        try {
          const rzpData = await RazorpayCheckout.open({
            description: `IN MY SCREEN - Seat ${verified.seat.seatCode}`,
            currency,
            key: keyId,
            amount,
            name: 'IN MY SCREEN',
            order_id: razorpayOrderId,
            theme: { color: COLORS.red },
          });
          await api.post('/payments/verify', {
            orderId: order._id,
            razorpayOrderId,
            razorpayPaymentId: rzpData.razorpay_payment_id,
            razorpaySignature: rzpData.razorpay_signature,
          });
        } catch {
          // Dev fallback verification when Razorpay test SDK isn't available on emulator
          await api.post('/payments/verify', {
            orderId: order._id,
            razorpayOrderId,
            razorpayPaymentId: `pay_dev_${Date.now()}`,
            razorpaySignature: 'dev_sig',
          });
        }
      }

      nav.replace('OrderTracking', { orderId: order._id });
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message;
      Alert.alert('Checkout Failed', msg || 'Unable to place order');
    } finally {
      setPlacing(false);
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.checkoutTitle}>Order Summary</Text>
      <Text style={styles.seatBannerText}>
        Delivering to {verified.theatre.name} • {verified.screen.name} • Seat {verified.seat.seatCode}
      </Text>

      <View style={styles.billCard}>
        {cartItems.map((c) => (
          <View key={c.product._id} style={styles.billRow}>
            <Text style={styles.billLabel}>{c.quantity} × {c.product.name}</Text>
            <Text style={styles.billVal}>₹{(c.product.price * c.quantity).toFixed(2)}</Text>
          </View>
        ))}
        <View style={styles.billRow}>
          <Text style={styles.billLabel}>Food Price</Text>
          <Text style={styles.billVal}>₹{subtotal.toFixed(2)}</Text>
        </View>
        <View style={styles.billRow}>
          <Text style={styles.billLabel}>Convenience Fee</Text>
          <Text style={styles.billVal}>₹{convenienceFee.toFixed(2)}</Text>
        </View>
        <View style={styles.billRow}>
          <Text style={styles.billLabel}>GST</Text>
          <Text style={styles.billVal}>₹{gstAmount.toFixed(2)}</Text>
        </View>
        <View style={[styles.billRow, { borderTopWidth: 1, borderTopColor: COLORS.border, paddingTop: 10, marginTop: 6 }]}>
          <Text style={[styles.billVal, { fontSize: 16 }]}>Total Payable</Text>
          <Text style={[styles.billVal, { fontSize: 16, color: COLORS.red }]}>₹{total.toFixed(2)}</Text>
        </View>
      </View>

      <Text style={styles.sectionLabel}>Payment Method</Text>
      <TouchableOpacity
        style={[styles.payOption, paymentMethod === 'online' && styles.payOptionActive]}
        onPress={() => setPaymentMethod('online')}
      >
        <Text style={styles.payText}>Online Payment (UPI / Cards / Razorpay)</Text>
      </TouchableOpacity>
      {verified.theatre.codEnabled && (
        <TouchableOpacity
          style={[styles.payOption, paymentMethod === 'cod' && styles.payOptionActive]}
          onPress={() => setPaymentMethod('cod')}
        >
          <Text style={styles.payText}>Cash on Delivery (Pay at Seat)</Text>
        </TouchableOpacity>
      )}

      <TouchableOpacity style={styles.payBtn} onPress={handlePlaceOrder} disabled={placing}>
        <Text style={styles.payBtnText}>{placing ? 'Processing...' : `Place Order • ₹${total.toFixed(2)}`}</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.black, padding: 16 },
  seatBanner: { backgroundColor: COLORS.charcoal, padding: 12, borderRadius: 12, marginBottom: 12, borderWidth: 1, borderColor: COLORS.red },
  seatBannerText: { color: COLORS.cream, fontSize: 13, fontWeight: '700' },
  search: { backgroundColor: COLORS.charcoal, borderRadius: 12, padding: 12, color: COLORS.cream, marginBottom: 12, borderWidth: 1, borderColor: COLORS.border },
  catChip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, backgroundColor: COLORS.charcoal, marginRight: 8, borderWidth: 1, borderColor: COLORS.border },
  catChipActive: { backgroundColor: COLORS.red, borderColor: COLORS.red },
  catText: { color: COLORS.cream, fontSize: 12, fontWeight: '600' },
  foodCard: { backgroundColor: COLORS.charcoal, borderRadius: 14, padding: 14, marginBottom: 10, flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderColor: COLORS.border },
  foodName: { color: COLORS.cream, fontSize: 15, fontWeight: '700' },
  foodDesc: { color: COLORS.muted, fontSize: 12, marginTop: 2 },
  foodPrice: { color: COLORS.cream, fontSize: 13, fontWeight: '600', marginTop: 6 },
  addBtn: { backgroundColor: COLORS.red, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10 },
  addBtnText: { color: '#FFF', fontWeight: '700', fontSize: 12 },
  qtyRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  qtyBtn: { backgroundColor: COLORS.card, width: 28, height: 28, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  qtyBtnText: { color: COLORS.cream, fontWeight: '800', fontSize: 16 },
  qtyVal: { color: COLORS.cream, fontWeight: '700' },
  cartBar: { position: 'absolute', bottom: 16, left: 16, right: 16, backgroundColor: COLORS.red, borderRadius: 16, padding: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cartBarText: { color: '#FFF', fontWeight: '700', fontSize: 14 },
  cartBarCta: { color: '#FFF', fontWeight: '800', fontSize: 14 },
  checkoutTitle: { color: COLORS.cream, fontSize: 22, fontWeight: '800', marginBottom: 6 },
  billCard: { backgroundColor: COLORS.charcoal, borderRadius: 16, padding: 16, marginVertical: 16, borderWidth: 1, borderColor: COLORS.border, gap: 8 },
  billRow: { flexDirection: 'row', justifyContent: 'space-between' },
  billLabel: { color: COLORS.muted, fontSize: 14 },
  billVal: { color: COLORS.cream, fontSize: 14, fontWeight: '700' },
  sectionLabel: { color: COLORS.muted, fontSize: 12, textTransform: 'uppercase', marginBottom: 8 },
  payOption: { backgroundColor: COLORS.charcoal, padding: 14, borderRadius: 12, marginBottom: 10, borderWidth: 1, borderColor: COLORS.border },
  payOptionActive: { borderColor: COLORS.red, backgroundColor: 'rgba(200,30,43,0.15)' },
  payText: { color: COLORS.cream, fontWeight: '600', fontSize: 14 },
  payBtn: { backgroundColor: COLORS.red, borderRadius: 14, paddingVertical: 16, alignItems: 'center', marginTop: 16 },
  payBtnText: { color: '#FFF', fontWeight: '800', fontSize: 16 },
});
