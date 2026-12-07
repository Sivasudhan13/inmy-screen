import React, { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { api } from '../config/api';

const LOGO = require('../assets/logo.png');

export interface StaffProfile {
  id: string;
  staffCode?: string;
  name: string;
  email: string;
  staffRole: string;
  theatreId: string;
}

interface LoginScreenProps {
  onLoginSuccess: (token: string, staff: StaffProfile) => void;
}

export function LoginScreen({ onLoginSuccess }: LoginScreenProps) {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleLogin = async () => {
    if (!identifier.trim() || !password) {
      setError('Enter your Staff ID (or Email) and password.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const res = await api.post('/auth/partner/login', {
        email: identifier.trim(),
        password,
      });
      const data = res.data?.data;
      if (data?.actorType !== 'staff' || !data?.staff) {
        setError('Please sign in with a Staff ID / Staff account.');
        return;
      }
      onLoginSuccess(data.token, data.staff);
    } catch (err: any) {
      setError(err?.response?.data?.error?.message || 'Invalid Staff ID or password.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.container}
    >
      <View style={styles.card}>
        <View style={styles.logoRow}>
          <Image source={LOGO} style={styles.logo} resizeMode="contain" />
          <View style={styles.badge}>
            <Text style={styles.badgeText}>IN MY SCREEN · STAFF</Text>
          </View>
        </View>
        <Text style={styles.title}>Staff Order Portal</Text>
        <Text style={styles.subtitle}>
          Sign in with the Staff ID &amp; password created by your theatre partner.
        </Text>

        {error ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        <Text style={styles.label}>Staff ID or Email</Text>
        <TextInput
          style={styles.input}
          placeholder="e.g. STF101 or staff@theatre.com"
          placeholderTextColor="#6E737D"
          autoCapitalize="none"
          value={identifier}
          onChangeText={setIdentifier}
        />

        <Text style={styles.label}>Password</Text>
        <TextInput
          style={styles.input}
          placeholder="••••••••"
          placeholderTextColor="#6E737D"
          secureTextEntry
          value={password}
          onChangeText={setPassword}
        />

        <TouchableOpacity
          style={[styles.button, loading && styles.buttonDisabled]}
          onPress={handleLogin}
          disabled={loading}
          activeOpacity={0.85}
        >
          {loading ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.buttonText}>Sign In to Order Queue</Text>
          )}
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0B0C0E',
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    backgroundColor: '#14161A',
    borderRadius: 20,
    padding: 24,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  badge: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(200,30,43,0.18)',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  logoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 14,
  },
  logo: {
    width: 44,
    height: 44,
    borderRadius: 10,
  },
  badgeText: {
    color: '#F87171',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
  },
  title: {
    color: '#F7F3EB',
    fontSize: 24,
    fontWeight: '800',
    marginBottom: 6,
  },
  subtitle: {
    color: '#8B909A',
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 20,
  },
  errorBox: {
    backgroundColor: 'rgba(200,30,43,0.18)',
    borderColor: '#C81E2B',
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
  },
  errorText: {
    color: '#FECACA',
    fontSize: 12,
    fontWeight: '600',
  },
  label: {
    color: '#8B909A',
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 6,
    marginTop: 8,
  },
  input: {
    backgroundColor: '#0B0C0E',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: '#F7F3EB',
    fontSize: 14,
  },
  button: {
    backgroundColor: '#C81E2B',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 22,
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  buttonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
});
