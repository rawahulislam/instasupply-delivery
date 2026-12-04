import { NativeModule, requireOptionalNativeModule } from 'expo';

import { BatteryStatus, BatteryStatusModuleEvents } from './BatteryStatus.types';

declare class BatteryStatusModule extends NativeModule<BatteryStatusModuleEvents> {
  getStatusAsync(): Promise<BatteryStatus>;
}

// Optional so the JS bundle still loads in an environment without the native
// build (the UI then shows "battery unavailable" instead of crashing).
export default requireOptionalNativeModule<BatteryStatusModule>('BatteryStatus');
