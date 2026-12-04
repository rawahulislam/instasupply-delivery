import { Redirect, Tabs } from 'expo-router';
import { CircleUser, Truck } from 'lucide-react-native';
import { useEffect } from 'react';

import { tabScreenOptions } from '@/components/TabBar';
import { useAuth } from '@/lib/auth';
import { registerForPush } from '@/lib/push';

export default function DriverLayout() {
  const { ready, verified, profile } = useAuth();

  useEffect(() => {
    if (profile?.role === 'driver') registerForPush(profile.id).catch((e) => console.warn('push', e));
  }, [profile?.id, profile?.role]);

  if (!ready) return null;
  if (!verified || profile?.role !== 'driver') return <Redirect href="/" />;

  return (
    <Tabs screenOptions={tabScreenOptions}>
      <Tabs.Screen name="index" options={{ title: 'Deliveries', tabBarIcon: ({ color }) => <Truck size={22} color={color} /> }} />
      <Tabs.Screen name="account" options={{ title: 'Account', tabBarIcon: ({ color }) => <CircleUser size={22} color={color} /> }} />
      <Tabs.Screen name="delivery/[id]" options={{ href: null, tabBarStyle: { display: 'none' } }} />
    </Tabs>
  );
}
