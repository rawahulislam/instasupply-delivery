import { shouldWarnBeforeDelivery } from 'battery-status';
import { router, useLocalSearchParams } from 'expo-router';
import { CheckCircle2, ChevronLeft, Home, Navigation, PackageCheck, Store } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import MapView, { Marker } from 'react-native-maps';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BatteryCard, useBattery } from '@/components/BatteryCard';
import { MapPin } from '@/components/MapPin';
import { Banner, Button, Divider, Pill, Row, Txt } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { deliveryStatusView, money, shortId } from '@/lib/format';
import { mapProvider } from '@/lib/maps';
import { supabase } from '@/lib/supabase';
import { startTracking, stopTracking, trackingDeliveryId } from '@/lib/tracking';
import type { Delivery, OrderItem } from '@/lib/types';
import { useRealtime } from '@/lib/useRealtime';
import { colors, mapStyle, radius, shadow, space } from '@/theme';

type Detail = Delivery & {
  orders: { id: string; customer_name: string; total_cents: number; currency: string; order_items: OrderItem[] } | null;
};

export default function DeliveryDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const battery = useBattery();
  const map = useRef<MapView>(null);
  const [d, setD] = useState<Detail | null>(null);
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data } = await supabase
      .from('deliveries')
      .select('*, orders(id, customer_name, total_cents, currency, order_items(id, product_name, quantity, unit_price_cents))')
      .eq('id', id)
      .maybeSingle();
    setD((data as unknown as Detail) ?? null);
    setMissing(!data);
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  useRealtime(`delivery:${id}`, [{ table: 'deliveries', filter: `id=eq.${id}` }], load);

  // Customer cancelled or delivery finished elsewhere: stop sharing location.
  useEffect(() => {
    if (d && (d.status === 'cancelled' || d.status === 'delivered')) {
      trackingDeliveryId().then((t) => {
        if (t === d.id) stopTracking();
      });
    }
  }, [d?.status, d?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!d) return;
    map.current?.fitToCoordinates(
      [
        { latitude: d.pickup_lat, longitude: d.pickup_lng },
        { latitude: d.dropoff_lat, longitude: d.dropoff_lng },
      ],
      { edgePadding: { top: 120, right: 60, bottom: 460, left: 60 }, animated: true },
    );
  }, [d?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function advance(next: 'picked_up' | 'delivered') {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const { error: e } = await supabase.rpc('advance_delivery', { p_delivery: id, p_next: next });
      if (e) throw e;
      if (next === 'picked_up') {
        const result = await startTracking(id);
        if (result === 'background_denied') {
          setNotice('Allow location "Always" in Settings so the customer can follow you while the app is in the background.');
        } else if (result === 'foreground_denied') {
          setNotice('Location is off, so the customer cannot see you on the map.');
        }
      } else {
        await stopTracking();
      }
      await load();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  function confirmPickup() {
    const warning = shouldWarnBeforeDelivery(battery);
    if (!warning) return advance('picked_up');
    Alert.alert(
      warning.kind === 'low_battery' ? 'Low battery' : 'Power saving is on',
      warning.message,
      [
        { text: 'Not yet', style: 'cancel' },
        { text: 'Start anyway', style: 'destructive', onPress: () => advance('picked_up') },
      ],
    );
  }

  function navigate(lat: number, lng: number) {
    const url =
      Platform.OS === 'android'
        ? `google.navigation:q=${lat},${lng}`
        : `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=driving`;
    Linking.openURL(url).catch(() => Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${lat},${lng}`));
  }

  if (!d) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', gap: space(4) }}>
        {missing ? <Txt color={colors.muted}>This delivery is not assigned to you.</Txt> : <ActivityIndicator color={colors.accent} />}
        {missing ? <Button title="Back" kind="secondary" onPress={() => router.replace('/driver')} /> : null}
      </View>
    );
  }

  const view = deliveryStatusView(d.status);
  const warning = d.status === 'assigned' ? shouldWarnBeforeDelivery(battery) : null;
  const target = d.status === 'assigned' ? { lat: d.pickup_lat, lng: d.pickup_lng } : { lat: d.dropoff_lat, lng: d.dropoff_lng };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <MapView
        ref={map}
        provider={mapProvider}
        style={StyleSheet.absoluteFill}
        customMapStyle={mapStyle}
        showsUserLocation
        initialRegion={{ latitude: d.pickup_lat, longitude: d.pickup_lng, latitudeDelta: 0.05, longitudeDelta: 0.05 }}>
        <Marker coordinate={{ latitude: d.pickup_lat, longitude: d.pickup_lng }} anchor={{ x: 0.5, y: 0.5 }} title="Pickup">
          <MapPin icon={Store} tint={colors.info} />
        </Marker>
        <Marker coordinate={{ latitude: d.dropoff_lat, longitude: d.dropoff_lng }} anchor={{ x: 0.5, y: 0.5 }} title="Drop-off">
          <MapPin icon={Home} />
        </Marker>
      </MapView>

      <Pressable onPress={() => router.back()} style={[styles.back, { top: insets.top + space(2) }]} hitSlop={10}>
        <ChevronLeft size={22} color={colors.text} />
      </Pressable>

      <View style={[styles.sheet, shadow, { paddingBottom: insets.bottom + space(4) }]}>
        <View style={styles.grabber} />
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: space(4) }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Pill label={view.label} color={view.color} icon={view.icon} />
            <Txt variant="label" color={colors.faint}>
              {d.orders ? shortId(d.orders.id) : ''}
            </Txt>
          </Row>

          <Txt variant="title">{d.orders?.customer_name || 'Customer'}</Txt>

          <View style={{ gap: space(3) }}>
            <Row style={{ gap: space(3) }}>
              <Store size={18} color={colors.info} />
              <Txt style={{ flex: 1 }} color={d.status === 'assigned' ? colors.text : colors.muted}>
                {d.pickup_address}
              </Txt>
            </Row>
            <View style={styles.connector} />
            <Row style={{ gap: space(3) }}>
              <Home size={18} color={colors.accent} />
              <Txt style={{ flex: 1 }} color={d.status === 'picked_up' ? colors.text : colors.muted}>
                {d.dropoff_address}
              </Txt>
            </Row>
          </View>

          {d.status === 'cancelled' ? (
            <Banner tone="danger" title="Order cancelled" body="The customer cancelled and was refunded. Do not deliver it." />
          ) : null}
          {notice ? <Banner tone="warning" title="Location sharing" body={notice} /> : null}
          {error ? <Banner tone="danger" title="Could not update" body={error} /> : null}
          {warning ? <BatteryCard status={battery} /> : null}

          <Divider />
          {(d.orders?.order_items ?? []).map((item) => (
            <Row key={item.id} style={{ justifyContent: 'space-between' }}>
              <Txt style={{ flex: 1 }} numberOfLines={1}>
                {item.quantity} x {item.product_name}
              </Txt>
            </Row>
          ))}
          {d.orders ? (
            <Row style={{ justifyContent: 'space-between' }}>
              <Txt color={colors.muted}>Order total (prepaid)</Txt>
              <Txt variant="heading">{money(d.orders.total_cents, d.orders.currency)}</Txt>
            </Row>
          ) : null}

          {d.status === 'assigned' || d.status === 'picked_up' ? (
            <Button title="Navigate" kind="secondary" icon={Navigation} onPress={() => navigate(target.lat, target.lng)} />
          ) : null}
          {d.status === 'assigned' ? (
            <Button title="Confirm pickup" icon={PackageCheck} onPress={confirmPickup} loading={busy} />
          ) : null}
          {d.status === 'picked_up' ? (
            <Button title="Mark delivered" icon={CheckCircle2} onPress={() => advance('delivered')} loading={busy} />
          ) : null}
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  back: {
    position: 'absolute',
    left: space(4),
    width: 44,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    maxHeight: '62%',
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: space(5),
    paddingTop: space(3),
  },
  grabber: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
    marginBottom: space(3),
  },
  connector: { width: 2, height: 14, backgroundColor: colors.border, marginLeft: 8 },
});
