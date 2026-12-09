import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { AuthProvider, useAuth } from './context/AuthContext';
import { SignInScreen, MobileOtpScreen } from './screens/AuthScreens';
import { HomeScreen } from './screens/HomeScreen';
import { QrScannerScreen } from './screens/QrScannerScreen';
import { MenuScreen, CheckoutScreen } from './screens/MenuAndCheckoutScreens';
import {
  OrderTrackingScreen,
  OrderHistoryScreen,
  NotificationsScreen,
  ProfileScreen,
} from './screens/OrderScreens';
import { ScreenAdvertisingScreen } from './screens/ScreenAdvertisingScreen';
import { COLORS } from './config/theme';

const Stack = createNativeStackNavigator();

function RootNavigator() {
  const { user, loading, requiresOnboarding } = useAuth();

  if (loading) return null;

  return (
    <Stack.Navigator
      screenOptions={{
        headerStyle: { backgroundColor: COLORS.charcoal },
        headerTintColor: COLORS.cream,
        contentStyle: { backgroundColor: COLORS.black },
      }}
    >
      {!user ? (
        <Stack.Screen name="SignIn" component={SignInScreen} options={{ headerShown: false }} />
      ) : requiresOnboarding ? (
        <Stack.Screen name="MobileOtp" component={MobileOtpScreen} options={{ title: 'Verify Mobile' }} />
      ) : (
        <>
          <Stack.Screen name="Home" component={HomeScreen} options={{ headerShown: false }} />
          <Stack.Screen name="QrScanner" component={QrScannerScreen} options={{ title: 'Scan Seat QR' }} />
          <Stack.Screen name="Menu" component={MenuScreen} options={{ title: 'Theatre Menu' }} />
          <Stack.Screen name="Checkout" component={CheckoutScreen} options={{ title: 'Checkout' }} />
          <Stack.Screen name="OrderTracking" component={OrderTrackingScreen} options={{ title: 'Order Status' }} />
          <Stack.Screen name="OrderHistory" component={OrderHistoryScreen} options={{ title: 'Order History' }} />
          <Stack.Screen name="Notifications" component={NotificationsScreen} options={{ title: 'Notifications' }} />
          <Stack.Screen name="Profile" component={ProfileScreen} options={{ title: 'Profile' }} />
          <Stack.Screen name="ScreenAdvertising" component={ScreenAdvertisingScreen} options={{ title: 'Screen Advertising' }} />
        </>
      )}
    </Stack.Navigator>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <NavigationContainer>
        <RootNavigator />
      </NavigationContainer>
    </AuthProvider>
  );
}
