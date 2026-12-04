import BatteryStatusModule from './src/BatteryStatusModule';
import type { BatteryStatus } from './src/BatteryStatus.types';

export type { BatteryState, BatteryStatus } from './src/BatteryStatus.types';
export { shouldWarnBeforeDelivery, LOW_BATTERY_THRESHOLD } from './src/rules';

export function isAvailable(): boolean {
  return BatteryStatusModule != null;
}

export async function getStatusAsync(): Promise<BatteryStatus | null> {
  return BatteryStatusModule ? BatteryStatusModule.getStatusAsync() : null;
}

export function addBatteryListener(listener: (status: BatteryStatus) => void): { remove(): void } {
  if (!BatteryStatusModule) return { remove() {} };
  return BatteryStatusModule.addListener('onBatteryChange', listener);
}
