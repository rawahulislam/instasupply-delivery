import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { colors } from '@/theme';
import { supabase } from './supabase';

export const DELIVERY_CHANNEL = 'deliveries';

// Show banners while the app is open too.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export async function registerForPush(userId: string): Promise<string | null> {
  // Android: real devices and Play-services emulators both get FCM tokens.
  // iOS would need an APNs key (paid Apple Developer account), so it is not registered.
  if (Platform.OS !== 'android') return null;

  await Notifications.setNotificationChannelAsync(DELIVERY_CHANNEL, {
    name: 'New deliveries',
    importance: Notifications.AndroidImportance.MAX,
    vibrationPattern: [0, 250, 200, 250],
    lightColor: colors.accent,
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
  });

  let { status } = await Notifications.getPermissionsAsync();
  if (status !== 'granted') {
    status = (await Notifications.requestPermissionsAsync()).status;
  }
  if (status !== 'granted') return null;

  // The raw FCM token; our Edge Functions send through Firebase directly.
  const token = (await Notifications.getDevicePushTokenAsync()).data as string;
  await supabase.from('profiles').update({ push_token: token }).eq('id', userId);
  return token;
}

export async function clearPushToken(userId: string) {
  await supabase.from('profiles').update({ push_token: null }).eq('id', userId);
}
