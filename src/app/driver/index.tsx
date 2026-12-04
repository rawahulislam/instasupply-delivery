import { router } from 'expo-router';
import { ChevronRight, MapPin, Power, Truck } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, Switch, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BatteryCard, useBattery } from '@/components/BatteryCard';
import { Banner, Card, EmptyState, IconBadge, Pill, Row, Txt } from '@/components/ui';
import { callFunction, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { deliveryStatusView, timeAgo } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { startTracking, trackingDeliveryId } from '@/lib/tracking';
import type { Delivery } from '@/lib/types';
import { useRealtime } from '@/lib/useRealtime';
import { colors, space } from '@/theme';

type DeliveryRow = Delivery & { orders: { customer_name: string; total_cents: number; order_items: { quantity: number }[] } | null };

export default function DriverHome() {
  const { profile, refreshProfile } = useAuth();
  const battery = useBattery();
  const [rows, setRows] = useState<DeliveryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [toggling, setToggling] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data } = await supabase
      .from('deliveries')
      .select('*, orders(customer_name, total_cents, order_items(quantity))')
      .order('created_at', { ascending: false })
      .limit(40);
    const list = (data as unknown as DeliveryRow[]) ?? [];
    setRows(list);
    setLoading(false);

    // App was killed mid-delivery: resume sharing location.
    const onTheWay = list.find((d) => d.status === 'picked_up');
    if (onTheWay && (await trackingDeliveryId()) !== onTheWay.id) startTracking(onTheWay.id).catch(() => {});
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useRealtime(profile ? `driver:${profile.id}` : null, [{ table: 'deliveries', filter: `driver_id=eq.${profile?.id}` }], load);

  async function toggle(next: boolean) {
    setToggling(true);
    setError(null);
    try {
      await callFunction('driver-availability', { available: next });
      await refreshProfile();
      await load();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setToggling(false);
    }
  }

  const active = rows.filter((d) => d.status === 'assigned' || d.status === 'picked_up');
  const done = rows.filter((d) => d.status === 'delivered' || d.status === 'cancelled').slice(0, 10);
  const online = profile?.is_available ?? false;

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView
        contentContainerStyle={{ padding: space(5), gap: space(4), paddingBottom: space(12) }}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={colors.accent} />}>
        <Txt variant="display">Hi, {profile?.full_name.split(' ')[0] || 'driver'}</Txt>

        <Card style={{ flexDirection: 'row', alignItems: 'center', gap: space(4), borderColor: online ? colors.accent + '66' : colors.border }}>
          <IconBadge icon={Power} tint={online ? colors.onAccent : colors.muted} bg={online ? colors.accent : colors.raised} />
          <View style={{ flex: 1 }}>
            <Txt variant="heading">{online ? 'You are online' : 'You are offline'}</Txt>
            <Txt variant="label" color={colors.muted} style={{ fontWeight: '500' }}>
              {online ? 'New paid orders are assigned to you.' : 'Go online to receive deliveries.'}
            </Txt>
          </View>
          <Switch
            value={online}
            disabled={toggling}
            onValueChange={toggle}
            trackColor={{ true: colors.accent, false: colors.border }}
            thumbColor={colors.text}
          />
        </Card>

        {error ? <Banner tone="danger" title="Could not update" body={error} /> : null}

        <BatteryCard status={battery} />

        <Txt variant="caption" color={colors.muted} style={{ marginTop: space(2) }}>
          Active deliveries
        </Txt>
        {active.length === 0 && !loading ? (
          <EmptyState icon={Truck} title="Nothing to deliver" body="When a customer pays, the delivery appears here and you get a notification." />
        ) : null}
        {active.map((d) => {
          const view = deliveryStatusView(d.status);
          const items = d.orders?.order_items.reduce((n, i) => n + i.quantity, 0) ?? 0;
          return (
            <Card key={d.id} onPress={() => router.push({ pathname: '/driver/delivery/[id]', params: { id: d.id } })} style={{ gap: space(3) }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <Pill label={view.label} color={view.color} icon={view.icon} />
                <Txt variant="label" color={colors.faint}>
                  {timeAgo(d.assigned_at ?? d.created_at)}
                </Txt>
              </Row>
              <Row style={{ gap: space(3) }}>
                <MapPin size={18} color={colors.muted} />
                <View style={{ flex: 1 }}>
                  <Txt variant="heading" numberOfLines={1}>
                    {d.dropoff_address}
                  </Txt>
                  <Txt variant="label" color={colors.muted} style={{ fontWeight: '500' }}>
                    {d.orders?.customer_name || 'Customer'} · {items} {items === 1 ? 'item' : 'items'}
                  </Txt>
                </View>
                <ChevronRight size={18} color={colors.faint} />
              </Row>
            </Card>
          );
        })}

        {done.length ? (
          <>
            <Txt variant="caption" color={colors.muted} style={{ marginTop: space(2) }}>
              Recent
            </Txt>
            {done.map((d) => {
              const view = deliveryStatusView(d.status);
              return (
                <Row key={d.id} style={{ gap: space(3), paddingVertical: space(2) }}>
                  <view.icon size={18} color={view.color} />
                  <Txt style={{ flex: 1 }} numberOfLines={1} color={colors.muted}>
                    {d.dropoff_address}
                  </Txt>
                  <Txt variant="label" color={colors.faint}>
                    {timeAgo(d.delivered_at ?? d.created_at)}
                  </Txt>
                </Row>
              );
            })}
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
