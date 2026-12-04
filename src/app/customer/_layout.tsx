import { Redirect, Stack } from 'expo-router';

import { useAuth } from '@/lib/auth';
import { CartProvider } from '@/lib/cart';
import { colors } from '@/theme';

// Tabs live inside a stack, so checkout and order details push over them with a
// back gesture. (Hidden tabs with href: null bounce back to the first tab.)
export default function CustomerLayout() {
  const { ready, verified, profile } = useAuth();
  if (!ready) return null;
  if (!verified || profile?.role !== 'customer') return <Redirect href="/" />;

  return (
    <CartProvider>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="checkout" />
        <Stack.Screen name="order/[id]" />
      </Stack>
    </CartProvider>
  );
}
