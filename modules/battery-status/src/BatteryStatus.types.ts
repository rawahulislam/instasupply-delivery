export type BatteryState = 'charging' | 'full' | 'unplugged' | 'unknown';

export type BatteryStatus = {
  /** 0 to 1, or -1 when unknown (for example on the iOS Simulator). */
  level: number;
  state: BatteryState;
  /** iOS Low Power Mode or Android Battery Saver. */
  isLowPowerMode: boolean;
};

export type BatteryStatusModuleEvents = {
  onBatteryChange: (status: BatteryStatus) => void;
};
