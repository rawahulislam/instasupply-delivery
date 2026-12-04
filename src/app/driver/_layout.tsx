import { Redirect, Stack } from 'expo-router';
import { useEffect } from 'react';

import { useAuth } from '@/lib/auth';
import { registerForPush } from '@/lib/push';
import { colors } from '@/theme';

export default function DriverLayout() {
  const { ready, verified, profile } = useAuth();

  useEffect(() => {
    if (profile?.role === 'driver') registerForPush(profile.id).catch((e) => console.warn('push', e));
  }, [profile?.id, profile?.role]);

  if (!ready) return null;
  if (!verified || profile?.role !== 'driver') return <Redirect href="/" />;

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="delivery/[id]" />
    </Stack>
  );
}
