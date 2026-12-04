import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';

import { colors } from '@/theme';
import { smallStore } from './secureStorage';
import { supabase } from './supabase';

// Must be defined at module scope so it exists when the OS wakes the app.
export const LOCATION_TASK = 'instasupply-driver-location';
const ACTIVE_KEY = 'active_delivery_id';

async function report(deliveryId: string, loc: Location.LocationObject) {
  const { error } = await supabase.rpc('report_location', {
    p_delivery: deliveryId,
    p_lat: loc.coords.latitude,
    p_lng: loc.coords.longitude,
    p_heading: loc.coords.heading ?? null,
    p_speed: loc.coords.speed ?? null,
    p_recorded_at: new Date(loc.timestamp).toISOString(),
  });
  // Delivery finished or cancelled elsewhere: stop sharing location.
  if (error?.code === 'P0002') await stopTracking();
  else if (error) console.warn('location report failed', error.message);
}

TaskManager.defineTask<{ locations: Location.LocationObject[] }>(LOCATION_TASK, async ({ data, error }) => {
  if (error || !data?.locations?.length) return;
  const deliveryId = await smallStore.get(ACTIVE_KEY);
  if (!deliveryId) return;
  await report(deliveryId, data.locations[data.locations.length - 1]);
});

export type TrackingResult = 'started' | 'foreground_denied' | 'background_denied';

export async function startTracking(deliveryId: string): Promise<TrackingResult> {
  const fg = await Location.requestForegroundPermissionsAsync();
  if (fg.status !== 'granted') return 'foreground_denied';
  const bg = await Location.requestBackgroundPermissionsAsync();
  if (bg.status !== 'granted') return 'background_denied';

  await smallStore.set(ACTIVE_KEY, deliveryId);
  if (await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK)) {
    await Location.stopLocationUpdatesAsync(LOCATION_TASK);
  }
  await Location.startLocationUpdatesAsync(LOCATION_TASK, {
    accuracy: Location.Accuracy.High,
    distanceInterval: 10,
    timeInterval: 5000,
    deferredUpdatesInterval: 5000,
    activityType: Location.ActivityType.AutomotiveNavigation,
    pausesUpdatesAutomatically: false,
    showsBackgroundLocationIndicator: true,
    foregroundService: {
      notificationTitle: 'Delivery in progress',
      notificationBody: 'Sharing your location with the customer until you mark it delivered.',
      notificationColor: colors.accent,
      killServiceOnDestroy: false,
    },
  });

  // First point right away so the customer sees the driver immediately.
  Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High })
    .then((loc) => report(deliveryId, loc))
    .catch(() => {});
  return 'started';
}

/** True when the background task is running for this delivery. */
export async function isTracking(deliveryId: string): Promise<boolean> {
  const running = await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK).catch(() => false);
  return running && (await smallStore.get(ACTIVE_KEY)) === deliveryId;
}

export async function stopTracking() {
  await smallStore.remove(ACTIVE_KEY);
  if (await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK)) {
    await Location.stopLocationUpdatesAsync(LOCATION_TASK);
  }
}

export async function trackingDeliveryId(): Promise<string | null> {
  const running = await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK).catch(() => false);
  return running ? smallStore.get(ACTIVE_KEY) : null;
}
