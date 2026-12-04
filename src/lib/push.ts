import Constants from 'expo-constants';
import * as Device from 'expo-device';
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
  if (!Device.isDevice) return null; // simulators cannot receive remote pushes

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(DELIVERY_CHANNEL, {
      name: 'New deliveries',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 200, 250],
      lightColor: colors.accent,
      sound: 'default',
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    });
  }

  let { status } = await Notifications.getPermissionsAsync();
  if (status !== 'granted') {
    status = (await Notifications.requestPermissionsAsync()).status;
  }
  if (status !== 'granted') return null;

  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId) {
    console.warn('EAS project id missing; push token not registered');
    return null;
  }
  const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
  await supabase.from('profiles').update({ expo_push_token: token }).eq('id', userId);
  return token;
}

export async function clearPushToken(userId: string) {
  await supabase.from('profiles').update({ expo_push_token: null }).eq('id', userId);
}
