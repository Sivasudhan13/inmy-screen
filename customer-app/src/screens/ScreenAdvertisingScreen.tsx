import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ScrollView, TextInput, Alert } from 'react-native';
import { COLORS } from '../config/theme';
import { api } from '../config/api';

type DurationSeconds = 10 | 15 | 20 | 30 | 60;
type BookingPeriod = 'day' | 'week' | 'month';
type ShowMode = 'all_shows' | 'single_show';

interface PartnerRateCard {
  _id: string;
  title: string;
  description?: string;
  contactPhone?: string;
  pricePerShow10s: number;
  showsPerDay: number;
}

const DURATIONS: { sec: DurationSeconds; maxMb: number }[] = [
  { sec: 10, maxMb: 15 },
  { sec: 15, maxMb: 25 },
  { sec: 20, maxMb: 35 },
  { sec: 30, maxMb: 50 },
  { sec: 60, maxMb: 100 },
];

const r2 = (n: number) => Number(n.toFixed(2));

export function ScreenAdvertisingScreen() {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [theatreInfo, setTheatreInfo] = useState<{ id: string; name: string } | null>(null);
  const [cards, setCards] = useState<PartnerRateCard[]>([]);
  const [selectedCardId, setSelectedCardId] = useState('');

  const [duration, setDuration] = useState<DurationSeconds>(10);
  const [period, setPeriod] = useState<BookingPeriod>('week');
  const [showMode, setShowMode] = useState<ShowMode>('all_shows');
  const [screens, setScreens] = useState(1);

  const [videoFileName, setVideoFileName] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [contactName, setContactName] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'online' | 'cod'>('online');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    api
      .get('/qr/demo-seat')
      .then(async (demo) => {
        const t = demo.data.data.theatre;
        setTheatreInfo({ id: t.id, name: t.name });
        const res = await api.get(`/ads/theatre/${t.id}/cards`);
        const list = (res.data.data.cards || []) as PartnerRateCard[];
        setCards(list);
        if (list.length > 0) setSelectedCardId(list[0]._id);
      })
      .catch(() => {});
  }, []);

  const selectedCard = useMemo(
    () => cards.find((c) => c._id === selectedCardId) || cards[0] || null,
    [cards, selectedCardId]
  );

  const maxVideoMb = DURATIONS.find((d) => d.sec === duration)?.maxMb || 15;

  const quote = useMemo(() => {
    if (!selectedCard) return null;
    const days = period === 'day' ? 1 : period === 'month' ? 28 : 7;
    const showsPerDay = showMode === 'single_show' ? 1 : selectedCard.showsPerDay || 4;
    const totalShows = days * showsPerDay * screens;
    const perShowRate = r2(selectedCard.pricePerShow10s * (duration / 10));
    const baseAdPrice = r2(perShowRate * totalShows);

    const transactionFee = r2(baseAdPrice * 0.07);
    const platformFee = r2(baseAdPrice * 0.01);
    const infrastructureFee = 6;
    const applicationFee = r2(baseAdPrice * 0.01);
    const applicationFeeGst = r2(applicationFee * 0.18);
    const convenienceFee = r2(transactionFee + platformFee + infrastructureFee + applicationFee);
    const convenienceFeeGst = r2(convenienceFee * 0.18);
    const gstAmount = r2(convenienceFeeGst + applicationFeeGst);
    const totalPayable = r2(baseAdPrice + convenienceFee + gstAmount);

    return { totalShows, perShowRate, baseAdPrice, convenienceFee, gstAmount, totalPayable };
  }, [selectedCard, duration, period, showMode, screens]);

  const handleNext = () => {
    if (step === 1) {
      if (!selectedCard) return Alert.alert('Unavailable', 'No active theatre ad card found.');
      setStep(2);
    } else if (step === 2) {
      if (!videoFileName.trim()) {
        return Alert.alert('Video Required', `Enter/attach your ${duration}s ad video filename (max ${maxVideoMb} MB).`);
      }
      setStep(3);
    } else if (step === 3) {
      if (businessName.trim().length < 2 || contactName.trim().length < 2 || mobileNumber.replace(/\D/g, '').length < 10) {
        return Alert.alert('Invalid Details', 'Enter business name, contact name, and 10-digit mobile number.');
      }
      setStep(4);
    }
  };

  const handlePayNow = async () => {
    if (!theatreInfo || !selectedCard || !quote) return;
    setSubmitting(true);
    try {
      const res = await api.post('/ads/bookings', {
        theatreId: theatreInfo.id,
        rateCardId: selectedCard._id,
        durationSeconds: duration,
        bookingPeriod: period,
        showMode,
        numberOfScreens: screens,
        businessName: businessName.trim(),
        contactName: contactName.trim(),
        mobileNumber: mobileNumber.trim(),
        videoUrl: `/uploads/ad-videos/${videoFileName.trim()}`,
        videoFileName: videoFileName.trim(),
        videoSizeBytes: 1024 * 1024,
        paymentMethod,
      });
      const { booking, payment } = res.data.data;
      if (paymentMethod === 'online' && payment) {
        await api.post(`/ads/bookings/${booking._id}/verify-payment`, {
          razorpayOrderId: payment.razorpayOrderId,
          razorpayPaymentId: `pay_dev_${Date.now()}`,
          razorpaySignature: 'dev_sig',
        });
      }
      Alert.alert('Confirmed', `Ad Booking Confirmed! Ref: ${booking.bookingRef}`);
      setStep(1);
    } catch {
      Alert.alert('Failed', 'Unable to complete booking right now.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 40 }}>
      <Text style={styles.badge}>{theatreInfo?.name || 'THEATRE SCREEN ADS'}</Text>
      <Text style={styles.title}>Book Screen Ad (Step {step}/4)</Text>

      {cards.length === 0 ? (
        <View style={styles.card}>
          <Text style={styles.billLabel}>No ad rate cards published by this theatre yet.</Text>
        </View>
      ) : (
        <>
          {step === 1 && (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>1. Select Theatre Ad Card &amp; Schedule</Text>
              {cards.map((c) => (
                <TouchableOpacity
                  key={c._id}
                  style={[styles.chip, selectedCard?._id === c._id && styles.chipActive]}
                  onPress={() => setSelectedCardId(c._id)}
                >
                  <Text style={styles.chipTitle}>{c.title}</Text>
                  <Text style={styles.chipSub}>₹{c.pricePerShow10s}/show (10s) • {c.showsPerDay} shows/day</Text>
                  {c.contactPhone ? <Text style={styles.billLabel}>Enquiry: {c.contactPhone}</Text> : null}
                </TouchableOpacity>
              ))}
              <View style={styles.row}>
                {DURATIONS.map((d) => (
                  <TouchableOpacity
                    key={d.sec}
                    style={[styles.pill, duration === d.sec && styles.pillActive]}
                    onPress={() => setDuration(d.sec)}
                  >
                    <Text style={styles.pillText}>{d.sec}s (Max {d.maxMb}MB)</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <View style={styles.row}>
                {(['day', 'week', 'month'] as BookingPeriod[]).map((p) => (
                  <TouchableOpacity
                    key={p}
                    style={[styles.pill, period === p && styles.pillActive]}
                    onPress={() => setPeriod(p)}
                  >
                    <Text style={styles.pillText}>{p.toUpperCase()}</Text>
                  </TouchableOpacity>
                ))}
                <TouchableOpacity
                  style={[styles.pill, showMode === 'all_shows' && styles.pillActive]}
                  onPress={() => setShowMode(showMode === 'all_shows' ? 'single_show' : 'all_shows')}
                >
                  <Text style={styles.pillText}>{showMode === 'all_shows' ? 'All Shows' : '1 Show'}</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.pill} onPress={() => setScreens((s) => (s >= 5 ? 1 : s + 1))}>
                  <Text style={styles.pillText}>{screens} Screen{screens > 1 ? 's' : ''}</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

          {step === 2 && (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>2. Upload Ad Video ({duration}s • Max {maxVideoMb} MB)</Text>
              <TextInput
                style={styles.input}
                placeholder="Video filename (e.g. promo_10s.mp4)"
                placeholderTextColor={COLORS.muted}
                value={videoFileName}
                onChangeText={setVideoFileName}
              />
            </View>
          )}

          {step === 3 && (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>3. Business Details</Text>
              <TextInput style={styles.input} placeholder="Business Name" placeholderTextColor={COLORS.muted} value={businessName} onChangeText={setBusinessName} />
              <TextInput style={styles.input} placeholder="Contact Name" placeholderTextColor={COLORS.muted} value={contactName} onChangeText={setContactName} />
              <TextInput style={styles.input} placeholder="Mobile Number" placeholderTextColor={COLORS.muted} keyboardType="phone-pad" value={mobileNumber} onChangeText={setMobileNumber} />
            </View>
          )}

          {step === 4 && quote && (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>4. Order Summary</Text>
              <View style={styles.billRow}><Text style={styles.billLabel}>Ad Package Price</Text><Text style={styles.billVal}>₹{quote.baseAdPrice.toFixed(2)}</Text></View>
              <View style={styles.billRow}><Text style={styles.billLabel}>Convenience Fee</Text><Text style={styles.billVal}>₹{quote.convenienceFee.toFixed(2)}</Text></View>
              <View style={styles.billRow}><Text style={styles.billLabel}>GST</Text><Text style={styles.billVal}>₹{quote.gstAmount.toFixed(2)}</Text></View>
              <View style={[styles.billRow, { borderTopWidth: 1, borderTopColor: COLORS.border, paddingTop: 8 }]}>
                <Text style={[styles.billVal, { fontSize: 16 }]}>Total Payable</Text>
                <Text style={[styles.billVal, { fontSize: 16, color: COLORS.red }]}>₹{quote.totalPayable.toFixed(2)}</Text>
              </View>
              <View style={[styles.row, { marginTop: 8 }]}>
                <TouchableOpacity
                  style={[styles.pill, paymentMethod === 'online' && styles.pillActive]}
                  onPress={() => setPaymentMethod('online')}
                >
                  <Text style={styles.pillText}>Online (Razorpay)</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.pill, paymentMethod === 'cod' && styles.pillActive]}
                  onPress={() => setPaymentMethod('cod')}
                >
                  <Text style={styles.pillText}>Cash on Delivery</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

          <View style={[styles.row, { marginTop: 16, justifyContent: 'space-between' }]}>
            {step > 1 ? (
              <TouchableOpacity style={styles.pill} onPress={() => setStep((s) => (s - 1) as 1 | 2 | 3 | 4)}>
                <Text style={styles.pillText}>← Back</Text>
              </TouchableOpacity>
            ) : <View />}
            {step < 4 ? (
              <TouchableOpacity style={styles.btn} onPress={handleNext}>
                <Text style={styles.btnText}>Next →</Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity style={styles.btn} onPress={handlePayNow} disabled={submitting}>
                <Text style={styles.btnText}>{submitting ? 'Processing...' : `Pay Now • ₹${quote?.totalPayable.toFixed(2)}`}</Text>
              </TouchableOpacity>
            )}
          </View>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.black, padding: 18 },
  badge: { color: COLORS.red, fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  title: { color: COLORS.cream, fontSize: 20, fontWeight: '900', marginTop: 4, marginBottom: 12 },
  card: { backgroundColor: COLORS.charcoal, borderRadius: 14, padding: 16, borderWidth: 1, borderColor: COLORS.border, gap: 10 },
  cardTitle: { color: COLORS.cream, fontSize: 14, fontWeight: '800' },
  chip: { backgroundColor: COLORS.black, borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, padding: 12 },
  chipActive: { borderColor: COLORS.red, backgroundColor: 'rgba(229,57,53,0.12)' },
  chipTitle: { color: COLORS.cream, fontSize: 13, fontWeight: '700' },
  chipSub: { color: COLORS.red, fontSize: 11, fontWeight: '600', marginTop: 2 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pill: { backgroundColor: COLORS.black, borderWidth: 1, borderColor: COLORS.border, borderRadius: 20, paddingHorizontal: 12, paddingVertical: 8 },
  pillActive: { backgroundColor: COLORS.red, borderColor: COLORS.red },
  pillText: { color: COLORS.cream, fontSize: 11, fontWeight: '700' },
  input: { backgroundColor: COLORS.black, borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, color: COLORS.cream, fontSize: 13 },
  billRow: { flexDirection: 'row', justifyContent: 'space-between' },
  billLabel: { color: COLORS.muted, fontSize: 13 },
  billVal: { color: COLORS.cream, fontSize: 13, fontWeight: '700' },
  btn: { backgroundColor: COLORS.red, borderRadius: 12, paddingHorizontal: 22, paddingVertical: 12, alignItems: 'center' },
  btnText: { color: '#fff', fontSize: 13, fontWeight: '800' },
});
