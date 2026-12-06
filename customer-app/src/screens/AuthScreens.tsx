import React, { useState } from 'react';
import { View, Text, TouchableOpacity, TextInput, StyleSheet, ActivityIndicator, Alert } from 'react-native';
import { COLORS } from '../config/theme';
import { useAuth } from '../context/AuthContext';
import { api } from '../config/api';

export function SignInScreen() {
  const { signInWithGoogle, signInDev } = useAuth();
  const [loading, setLoading] = useState(false);

  const handleGoogle = async () => {
    setLoading(true);
    try {
      await signInWithGoogle();
    } catch {
      // Fallback for emulator / dev testing when Google Play Services isn't configured
      Alert.alert(
        'Google Sign-In',
        'Google Play Services not configured on this device. Use Quick Demo Sign-In?',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Demo Sign-In',
            onPress: async () => {
              await signInDev('customer@inmyscreen.com', 'Aarav Sharma');
            },
          },
        ]
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.brandBox}>
        <View style={styles.logoBadge}>
          <Text style={styles.logoText}>IM</Text>
        </View>
        <Text style={styles.title}>IN MY SCREEN</Text>
        <Text style={styles.subtitle}>Scan your theatre seat QR & order food right to your seat.</Text>
      </View>

      <TouchableOpacity style={styles.googleBtn} onPress={handleGoogle} disabled={loading}>
        {loading ? (
          <ActivityIndicator color="#FFF" />
        ) : (
          <Text style={styles.googleBtnText}>Continue with Google</Text>
        )}
      </TouchableOpacity>
    </View>
  );
}

export function MobileOtpScreen() {
  const { user, refreshUser } = useAuth();
  const [fullName, setFullName] = useState(user?.fullName || '');
  const [mobileNumber, setMobileNumber] = useState('');
  const [otp, setOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSendOtp = async () => {
    if (mobileNumber.length < 10) {
      return Alert.alert('Invalid Number', 'Please enter a valid 10-digit mobile number.');
    }
    setLoading(true);
    try {
      const res = await api.post('/auth/customer/send-otp', { fullName, mobileNumber });
      setOtpSent(true);
      if (res.data.data?.devOtp) {
        Alert.alert('OTP Sent', `Development OTP: ${res.data.data.devOtp}`);
      }
    } catch (err: unknown) {
      Alert.alert('Error', 'Could not send OTP');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async () => {
    setLoading(true);
    try {
      await api.post('/auth/customer/verify-otp', { otp });
      await refreshUser();
    } catch {
      Alert.alert('Verification Failed', 'Invalid or expired OTP.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.heading}>Complete Your Profile</Text>
      <Text style={styles.subtitle}>Verify your mobile number to receive seat delivery updates.</Text>

      <TextInput
        style={styles.input}
        placeholder="Full Name"
        placeholderTextColor={COLORS.muted}
        value={fullName}
        onChangeText={setFullName}
      />
      <TextInput
        style={styles.input}
        placeholder="Mobile Number"
        placeholderTextColor={COLORS.muted}
        keyboardType="phone-pad"
        value={mobileNumber}
        onChangeText={setMobileNumber}
      />

      {otpSent && (
        <TextInput
          style={styles.input}
          placeholder="6-Digit OTP"
          placeholderTextColor={COLORS.muted}
          keyboardType="number-pad"
          maxLength={6}
          value={otp}
          onChangeText={setOtp}
        />
      )}

      <TouchableOpacity
        style={styles.googleBtn}
        onPress={otpSent ? handleVerifyOtp : handleSendOtp}
        disabled={loading}
      >
        <Text style={styles.googleBtnText}>
          {loading ? 'Please wait...' : otpSent ? 'Verify & Continue' : 'Send OTP'}
        </Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.black, padding: 24, justifyContent: 'center' },
  brandBox: { alignItems: 'center', marginBottom: 40 },
  logoBadge: {
    width: 68,
    height: 68,
    borderRadius: 18,
    backgroundColor: COLORS.red,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  logoText: { color: '#FFF', fontSize: 26, fontWeight: '900' },
  title: { color: COLORS.cream, fontSize: 28, fontWeight: '800', letterSpacing: 1.5 },
  heading: { color: COLORS.cream, fontSize: 24, fontWeight: '800', marginBottom: 8 },
  subtitle: { color: COLORS.muted, fontSize: 14, textAlign: 'center', marginTop: 8, marginBottom: 24 },
  input: {
    backgroundColor: COLORS.charcoal,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    padding: 14,
    color: COLORS.cream,
    marginBottom: 12,
    fontSize: 15,
  },
  googleBtn: {
    backgroundColor: COLORS.red,
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 8,
  },
  googleBtnText: { color: '#FFF', fontWeight: '700', fontSize: 16 },
});
