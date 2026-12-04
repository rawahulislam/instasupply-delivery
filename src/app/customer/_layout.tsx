import { Redirect, Tabs } from 'expo-router';
import { CircleUser, ReceiptText, Store } from 'lucide-react-native';

import { tabScreenOptions } from '@/components/TabBar';
import { useAuth } from '@/lib/auth';
import { CartProvider } from '@/lib/cart';

export default function CustomerLayout() {
  const { ready, verified, profile } = useAuth();
  if (!ready) return null;
  if (!verified || profile?.role !== 'customer') return <Redirect href="/" />;

  return (
    <CartProvider>
      <Tabs screenOptions={tabScreenOptions}>
        <Tabs.Screen name="index" options={{ title: 'Shop', tabBarIcon: ({ color }) => <Store size={22} color={color} /> }} />
        <Tabs.Screen name="orders" options={{ title: 'Orders', tabBarIcon: ({ color }) => <ReceiptText size={22} color={color} /> }} />
        <Tabs.Screen name="account" options={{ title: 'Account', tabBarIcon: ({ color }) => <CircleUser size={22} color={color} /> }} />
        <Tabs.Screen name="checkout" options={{ href: null, tabBarStyle: { display: 'none' } }} />
        <Tabs.Screen name="order/[id]" options={{ href: null, tabBarStyle: { display: 'none' } }} />
      </Tabs>
    </CartProvider>
  );
}
