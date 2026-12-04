import * as Location from 'expo-location';
import { useEffect, useState } from 'react';

export type DevicePosition = { latitude: number; longitude: number; heading: number | null };

/**
 * This phone's position while a screen is open (foreground only; background
 * reporting is done by the tracking task). Starts once location permission is
 * granted; pass a changing `key` to check again after asking for permission.
 */
export function useDeviceLocation(enabled: boolean, key?: unknown): DevicePosition | null {
  const [position, setPosition] = useState<DevicePosition | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let sub: Location.LocationSubscription | null = null;
    let cancelled = false;
    (async () => {
      const { granted } = await Location.getForegroundPermissionsAsync();
      if (!granted || cancelled) return;
      sub = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.High, distanceInterval: 3, timeInterval: 1000 },
        ({ coords }) =>
          setPosition({
            latitude: coords.latitude,
            longitude: coords.longitude,
            heading: coords.heading != null && coords.heading >= 0 ? coords.heading : null,
          }),
      );
      if (cancelled) sub.remove();
    })().catch(() => {});
    return () => {
      cancelled = true;
      sub?.remove();
    };
  }, [enabled, key]);

  return position;
}
