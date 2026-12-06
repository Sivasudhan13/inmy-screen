import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator, Alert, TextInput } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Camera, useCameraDevice, useCameraPermission, useCodeScanner } from 'react-native-vision-camera';
import { COLORS } from '../config/theme';
import { api } from '../config/api';

interface VerifiedSeatData {
  qrId: string;
  theatre: { id: string; name: string; codEnabled: boolean };
  screen: { id: string; name: string };
  seat: { id: string; seatCode: string; seatType: string };
  showSession: { id: string; movieTitle: string; showTimeLabel: string };
}

export function QrScannerScreen() {
  const nav = useNavigation<any>();
  const device = useCameraDevice('back');
  const { hasPermission, requestPermission } = useCameraPermission();
  const [scanning, setScanning] = useState(true);
  const [validating, setValidating] = useState(false);
  const [verified, setVerified] = useState<VerifiedSeatData | null>(null);
  const [manualInput, setManualInput] = useState('');

  useEffect(() => {
    if (!hasPermission) {
      requestPermission();
    }
  }, [hasPermission]);

  const validateQrContent = async (qrContent: string) => {
    if (validating || !qrContent) return;
    setScanning(false);
    setValidating(true);
    try {
      const res = await api.post('/qr/validate', { qrContent });
      setVerified(res.data.data);
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message;
      Alert.alert('QR Verification Failed', msg || 'Invalid or inactive seat QR code.', [
        { text: 'Scan Again', onPress: () => setScanning(true) },
      ]);
    } finally {
      setValidating(false);
    }
  };

  const codeScanner = useCodeScanner({
    codeTypes: ['qr'],
    onCodeScanned: (codes) => {
      if (!scanning || codes.length === 0) return;
      const val = codes[0]?.value;
      if (val) validateQrContent(val);
    },
  });

  const handleContinue = async () => {
    if (!verified) return;
    try {
      const res = await api.post('/qr/create-seat-session', { qrId: verified.qrId });
      nav.replace('Menu', {
        session: res.data.data,
        verified,
      });
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message;
      Alert.alert('Session Error', msg || 'Could not start seat ordering session');
    }
  };

  if (verified) {
    return (
      <View style={styles.container}>
        <View style={styles.verifiedCard}>
          <Text style={styles.verifiedBadge}>SEAT VERIFIED</Text>
          <Text style={styles.verifiedMsg}>Your seat has been successfully verified.</Text>

          <View style={styles.detailRow}><Text style={styles.label}>Theatre</Text><Text style={styles.val}>{verified.theatre.name}</Text></View>
          <View style={styles.detailRow}><Text style={styles.label}>Screen</Text><Text style={styles.val}>{verified.screen.name}</Text></View>
          <View style={styles.detailRow}><Text style={styles.label}>Movie</Text><Text style={styles.val}>{verified.showSession.movieTitle}</Text></View>
          <View style={styles.detailRow}><Text style={styles.label}>Show Time</Text><Text style={styles.val}>{verified.showSession.showTimeLabel}</Text></View>
          <View style={styles.detailRow}><Text style={styles.label}>Seat</Text><Text style={[styles.val, { color: COLORS.red, fontSize: 18 }]}>{verified.seat.seatCode}</Text></View>

          <TouchableOpacity style={styles.continueBtn} onPress={handleContinue}>
            <Text style={styles.continueText}>CONTINUE TO FOOD MENU</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {hasPermission && device ? (
        <View style={styles.cameraBox}>
          <Camera style={StyleSheet.absoluteFill} device={device} isActive={scanning} codeScanner={codeScanner} />
          <View style={styles.overlay}>
            <View style={styles.scanFrame} />
            <Text style={styles.scanHint}>Align the Seat QR Code inside the frame</Text>
          </View>
        </View>
      ) : (
        <View style={styles.noCamBox}>
          <Text style={styles.scanHint}>Camera unavailable or permission pending.</Text>
          <TextInput
            style={styles.manualInput}
            placeholder="Paste Seat QR URL or Token (Dev)"
            placeholderTextColor={COLORS.muted}
            value={manualInput}
            onChangeText={setManualInput}
          />
          <TouchableOpacity style={styles.continueBtn} onPress={() => validateQrContent(manualInput)}>
            <Text style={styles.continueText}>Validate QR Token</Text>
          </TouchableOpacity>
        </View>
      )}
      {validating && <ActivityIndicator size="large" color={COLORS.red} style={{ marginTop: 20 }} />}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.black, padding: 20, justifyContent: 'center' },
  cameraBox: { height: 420, borderRadius: 20, overflow: 'hidden', borderWidth: 1, borderColor: COLORS.border },
  overlay: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.35)' },
  scanFrame: { width: 220, height: 220, borderWidth: 3, borderColor: COLORS.red, borderRadius: 18 },
  scanHint: { color: COLORS.cream, marginTop: 16, fontSize: 13, fontWeight: '600' },
  noCamBox: { backgroundColor: COLORS.charcoal, padding: 20, borderRadius: 16, gap: 12 },
  manualInput: { backgroundColor: COLORS.black, borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, padding: 12, color: COLORS.cream },
  verifiedCard: { backgroundColor: COLORS.charcoal, borderRadius: 20, padding: 24, borderWidth: 1, borderColor: COLORS.border },
  verifiedBadge: { color: COLORS.green, fontSize: 12, fontWeight: '800', letterSpacing: 1.5, marginBottom: 6 },
  verifiedMsg: { color: COLORS.cream, fontSize: 18, fontWeight: '700', marginBottom: 20 },
  detailRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  label: { color: COLORS.muted, fontSize: 14 },
  val: { color: COLORS.cream, fontSize: 14, fontWeight: '700' },
  continueBtn: { backgroundColor: COLORS.red, borderRadius: 14, paddingVertical: 16, alignItems: 'center', marginTop: 20 },
  continueText: { color: '#FFF', fontWeight: '800', fontSize: 15 },
});
