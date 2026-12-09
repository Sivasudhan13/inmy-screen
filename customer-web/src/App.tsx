import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SessionProvider } from './context/SessionContext';
import { LandingPage, SeatVerificationPage } from './pages/LandingAndQrPage';
import { MenuPage } from './pages/MenuPage';
import { CartPage, CheckoutPage } from './pages/CartAndCheckoutPage';
import {
  OrderSuccessPage,
  OrderTrackingPage,
  OrderHistoryPage,
  DigitalInvoicePage,
} from './pages/OrderSuccessAndTrackingPage';
import {
  ProfilePage,
  NotificationsPage,
  SupportPage,
  LegalPage,
  DeleteAccountPage,
} from './pages/ProfileAndSupportPage';
import { ScreenAdvertisingPage } from './pages/ScreenAdvertisingPage';

const queryClient = new QueryClient();

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <SessionProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/seat/:secureToken" element={<SeatVerificationPage />} />
            <Route path="/menu" element={<MenuPage />} />
            <Route path="/product/:productId" element={<MenuPage />} />
            <Route path="/cart" element={<CartPage />} />
            <Route path="/checkout" element={<CheckoutPage />} />
            <Route path="/order-success/:orderId" element={<OrderSuccessPage />} />
            <Route path="/orders" element={<OrderHistoryPage />} />
            <Route path="/orders/:orderId" element={<OrderTrackingPage />} />
            <Route path="/orders/:orderId/track" element={<OrderTrackingPage />} />
            <Route path="/invoices/:orderId" element={<DigitalInvoicePage />} />
            <Route path="/profile" element={<ProfilePage />} />
            <Route path="/notifications" element={<NotificationsPage />} />
            <Route path="/support" element={<SupportPage />} />
            <Route path="/advertise" element={<ScreenAdvertisingPage />} />
            <Route
              path="/privacy-policy"
              element={
                <LegalPage
                  title="Privacy Policy"
                  body="IN MY SCREEN collects only your name, mobile number, and seat ordering session details required to deliver food to your theatre seat and issue digital tax invoices. For Theatre Screen Advertising bookings, we additionally collect your business name, contact details, and uploaded ad video solely for slot verification, theatre screening, and tax invoicing with the selected theatre partner. You may download, print, screenshot, or share your digital bills at any time. Support: +91 8144337544."
                />
              }
            />
            <Route
              path="/terms"
              element={
                <LegalPage
                  title="Terms & Conditions"
                  body="Food orders are bound to the verified theatre, screen, physical seat, and active show session. Screen Advertising bookings are bound to the selected theatre's published rate card, duration, and show schedule; uploaded video creatives must comply with applicable cinema certification guidelines. Developed by InMyScreen. Support: +91 8144337544."
                />
              }
            />
            <Route
              path="/refund-policy"
              element={
                <LegalPage
                  title="Refund & Cancellation Policy"
                  body="Orders cannot be cancelled once the theatre canteen starts preparation. If an order is rejected, unavailable, or a payment is deducted without order confirmation, a full refund is initiated to the original payment method within 5–7 business days. For assistance, call +91 8144337544."
                />
              }
            />
            <Route path="/account/delete" element={<DeleteAccountPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </SessionProvider>
    </QueryClientProvider>
  );
}
