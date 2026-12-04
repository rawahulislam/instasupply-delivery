import { describe, expect, it } from 'vitest';
import { shouldWarnBeforeDelivery } from './rules';

describe('shouldWarnBeforeDelivery', () => {
  it('warns under 20% when not charging', () => {
    expect(shouldWarnBeforeDelivery({ level: 0.19, state: 'unplugged', isLowPowerMode: false })?.kind).toBe('low_battery');
  });
  it('does not warn at exactly 20% or while charging', () => {
    expect(shouldWarnBeforeDelivery({ level: 0.2, state: 'unplugged', isLowPowerMode: false })).toBeNull();
    expect(shouldWarnBeforeDelivery({ level: 0.1, state: 'charging', isLowPowerMode: false })).toBeNull();
  });
  it('warns about low-power mode and ignores unknown level', () => {
    expect(shouldWarnBeforeDelivery({ level: -1, state: 'unknown', isLowPowerMode: true })?.kind).toBe('low_power_mode');
    expect(shouldWarnBeforeDelivery({ level: -1, state: 'unknown', isLowPowerMode: false })).toBeNull();
  });
});
