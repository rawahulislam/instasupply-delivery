import { addBatteryListener, type BatteryStatus, getStatusAsync, isAvailable, shouldWarnBeforeDelivery } from 'battery-status';
import { Battery, BatteryCharging, BatteryLow, BatteryWarning, Leaf } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { Card, IconBadge, Pill, Row, Txt } from '@/components/ui';
import { colors, space } from '@/theme';

/** Live battery state from our own Swift/Kotlin module. */
export function useBattery() {
  const [status, setStatus] = useState<BatteryStatus | null>(null);
  useEffect(() => {
    let alive = true;
    getStatusAsync()
      .then((s) => alive && setStatus(s))
      .catch(() => {});
    const sub = addBatteryListener((s) => setStatus(s));
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);
  return status;
}

export function BatteryCard({ status }: { status: BatteryStatus | null }) {
  if (!isAvailable()) {
    return (
      <Card>
        <Txt color={colors.muted}>Battery module not in this build. Use a development build.</Txt>
      </Card>
    );
  }
  const warning = shouldWarnBeforeDelivery(status);
  const pct = status && status.level >= 0 ? Math.round(status.level * 100) : null;
  const charging = status?.state === 'charging' || status?.state === 'full';
  const tint = warning?.kind === 'low_battery' ? colors.danger : warning ? colors.warning : colors.success;
  const Icon = charging ? BatteryCharging : warning?.kind === 'low_battery' ? BatteryLow : warning ? BatteryWarning : Battery;

  return (
    <Card style={{ gap: space(3) }}>
      <Row style={{ gap: space(4) }}>
        <IconBadge icon={Icon} tint={tint} />
        <View style={{ flex: 1, gap: 2 }}>
          <Txt variant="caption" color={colors.muted}>
            Phone battery
          </Txt>
          <Txt variant="title">{pct == null ? 'Unknown' : `${pct}%`}</Txt>
        </View>
        <View style={{ alignItems: 'flex-end', gap: 6 }}>
          {charging ? <Pill label="Charging" color={colors.success} /> : null}
          {status?.isLowPowerMode ? <Pill label="Power saving" color={colors.warning} icon={Leaf} /> : null}
        </View>
      </Row>
      <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.border, overflow: 'hidden' }}>
        <View style={{ width: `${pct ?? 0}%`, height: '100%', backgroundColor: tint }} />
      </View>
      {warning ? (
        <Txt variant="label" color={tint} style={{ fontWeight: '500', lineHeight: 18 }}>
          {warning.message}
        </Txt>
      ) : null}
    </Card>
  );
}
