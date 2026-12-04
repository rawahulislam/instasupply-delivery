import type { BatteryStatus } from './BatteryStatus.types';

export const LOW_BATTERY_THRESHOLD = 0.2;

export type BatteryWarning = { kind: 'low_battery' | 'low_power_mode'; message: string };

/** Warn before a delivery when the battery is under 20% (and not charging) or power saving is on. */
export function shouldWarnBeforeDelivery(status: BatteryStatus | null): BatteryWarning | null {
  if (!status) return null;
  const charging = status.state === 'charging' || status.state === 'full';
  if (status.level >= 0 && status.level < LOW_BATTERY_THRESHOLD && !charging) {
    return {
      kind: 'low_battery',
      message: `Battery is at ${Math.round(status.level * 100)}%. Live tracking may stop before you finish. Charge before starting.`,
    };
  }
  if (status.isLowPowerMode) {
    return {
      kind: 'low_power_mode',
      message: 'Power saving is on. It can pause location updates while the app is in the background.',
    };
  }
  return null;
}
