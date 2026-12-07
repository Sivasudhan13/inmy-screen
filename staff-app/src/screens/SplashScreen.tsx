import React, { useEffect, useRef } from 'react';
import { Animated, Image, StyleSheet, Text, View } from 'react-native';

const LOGO = require('../assets/logo.png');

export function SplashScreen() {
  const fade = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(0.9)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fade, {
        toValue: 1,
        duration: 550,
        useNativeDriver: true,
      }),
      Animated.spring(scale, {
        toValue: 1,
        friction: 7,
        useNativeDriver: true,
      }),
    ]).start();
  }, [fade, scale]);

  return (
    <View style={styles.container}>
      <Animated.View style={[styles.centerBox, { opacity: fade, transform: [{ scale }] }]}>
        <Image source={LOGO} style={styles.logo} resizeMode="contain" />
        <Text style={styles.brand}>IN MY SCREEN</Text>
        <View style={styles.staffBadge}>
          <Text style={styles.staffBadgeText}>STAFF</Text>
        </View>
        <Text style={styles.tagline}>Theatre Seat Order &amp; Delivery Queue</Text>
      </Animated.View>
      <Text style={styles.footer}>IN MY SCREEN · THEATRE OPERATIONS</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0B0C0E',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  centerBox: {
    alignItems: 'center',
  },
  logo: {
    width: 116,
    height: 116,
    borderRadius: 26,
    marginBottom: 20,
  },
  brand: {
    color: '#F7F3EB',
    fontSize: 28,
    fontWeight: '900',
    letterSpacing: 2,
  },
  staffBadge: {
    marginTop: 8,
    backgroundColor: '#C81E2B',
    paddingHorizontal: 18,
    paddingVertical: 5,
    borderRadius: 999,
  },
  staffBadgeText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '900',
    letterSpacing: 3,
  },
  tagline: {
    color: '#8B909A',
    fontSize: 13,
    marginTop: 14,
  },
  footer: {
    position: 'absolute',
    bottom: 28,
    color: '#525760',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.5,
  },
});
