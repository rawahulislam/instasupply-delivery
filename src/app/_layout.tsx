import '@/lib/tracking'; // registers the background location task at startup
import '@/lib/push'; // sets the foreground notification handler

import {
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  PlusJakartaSans_800ExtraBold,
  useFonts,
} from '@expo-google-fonts/plus-jakarta-sans';
import { StripeProvider } from '@stripe/stripe-react-native';
import * as Notifications from 'expo-notifications';
import { router, Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { BrandIntro } from '@/components/BrandIntro';
import { AuthProvider, useAuth } from '@/lib/auth';
import { colors } from '@/theme';

// Keep the native splash (the mark on black) up until the brand font is ready,
// then hand over to BrandIntro, which animates from the same picture.
SplashScreen.preventAutoHideAsync().catch(() => {});
SplashScreen.setOptions({ fade: true, duration: 200 });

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
  const [fontsLoaded, fontError] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
  });
  // Never hold the splash for long: if the fonts are slow (dev server, cold
  // start), start with the system font and let them swap in when they arrive.
  const [timedOut, setTimedOut] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setTimedOut(true), 3000);
    return () => clearTimeout(t);
  }, []);
  const ready = fontsLoaded || Boolean(fontError) || timedOut;
  useEffect(() => {
    if (ready) SplashScreen.hide();
  }, [ready]);
  if (!ready) return null;

  return (
    <SafeAreaProvider>
      <StripeProvider
        publishableKey={process.env.EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? ''}
        urlScheme="instasupply"
        merchantIdentifier="merchant.ca.instasupply.delivery">
        <AuthProvider>
          <StatusBar style="dark" />
          <NotificationRouter />
          <Stack
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: colors.bg },
              animation: 'fade',
            }}
          />
          <BrandIntro />
        </AuthProvider>
      </StripeProvider>
    </SafeAreaProvider>
  );
}
