import '@/lib/tracking'; // registers the background location task at startup
import '@/lib/push'; // sets the foreground notification handler

import { StripeProvider } from '@stripe/stripe-react-native';
import * as Notifications from 'expo-notifications';
import { router, Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AuthProvider, useAuth } from '@/lib/auth';
import { colors } from '@/theme';

// Opens the delivery when a driver taps a push: works when the app was open,
// in the background, or fully closed (last response is read on cold start).
function NotificationRouter() {
  const { profile } = useAuth();
  const response = Notifications.useLastNotificationResponse();
  const handled = useRef<string | null>(null);

  useEffect(() => {
    if (!response || profile?.role !== 'driver') return;
    if (response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
    const id = response.notification.request.identifier;
    if (handled.current === id) return;
    handled.current = id;
    const deliveryId = response.notification.request.content.data?.deliveryId;
    if (typeof deliveryId === 'string' && /^[0-9a-f-]{36}$/i.test(deliveryId)) {
      router.push({ pathname: '/driver/delivery/[id]', params: { id: deliveryId } });
    }
    Notifications.clearLastNotificationResponseAsync().catch(() => {});
  }, [response, profile?.role]);

  return null;
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <StripeProvider
        publishableKey={process.env.EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? ''}
        urlScheme="instasupply"
        merchantIdentifier="merchant.ca.instasupply.delivery">
        <AuthProvider>
          <StatusBar style="light" />
          <NotificationRouter />
          <Stack
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: colors.bg },
              animation: 'fade',
            }}
          />
        </AuthProvider>
      </StripeProvider>
    </SafeAreaProvider>
  );
}
