import { shouldWarnBeforeDelivery } from 'battery-status';
import { router, useLocalSearchParams } from 'expo-router';
import { CheckCircle2, ChevronLeft, Clock, Home, Navigation, PackageCheck, StickyNote, Store } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Camera, type CameraRef, GeoJSONSource, Layer, Map, Marker } from '@maplibre/maplibre-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BatteryCard, useBattery } from '@/components/BatteryCard';
import { DriverMarker } from '@/components/DriverMarker';
import { MapPin } from '@/components/MapPin';
import { Banner, Button, Divider, Pill, Row, Txt } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { deliveryStatusView, money, shortId } from '@/lib/format';
import { fitPoints, MAP_STYLE, toLngLat } from '@/lib/maps';
import { useDeviceLocation } from '@/lib/useDeviceLocation';
import { useRoadRoute } from '@/lib/useRoadRoute';
import { useSmoothCoordinate } from '@/lib/useSmoothCoordinate';
import { supabase } from '@/lib/supabase';
import { isTracking, startTracking, stopTracking, trackingDeliveryId } from '@/lib/tracking';
import type { Delivery, OrderItem } from '@/lib/types';
import { useRealtime } from '@/lib/useRealtime';
import { colors, radius, shadow, space } from '@/theme';

type Detail = Delivery & {
  orders: { id: string; customer_name: string; total_cents: number; currency: string; delivery_notes: string; order_items: OrderItem[] } | null;
};

export default function DeliveryDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const battery = useBattery();
  const camera = useRef<CameraRef>(null);
  const [mapReady, setMapReady] = useState(false);
  // Frame the pins in the part of the map the bottom sheet doesn't cover.
  const [sheetHeight, setSheetHeight] = useState(0);
  const [d, setD] = useState<Detail | null>(null);
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data } = await supabase
      .from('deliveries')
      .select('*, orders(id, customer_name, total_cents, currency, delivery_notes, order_items(id, product_name, quantity, unit_price_cents))')
      .eq('id', id)
      .maybeSingle();
    setD((data as unknown as Detail) ?? null);
    setMissing(!data);
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  useRealtime(`delivery:${id}`, [{ table: 'deliveries', filter: `id=eq.${id}` }], load);

  // Share the location for the whole delivery, so the customer can watch the
  // driver head to the hub and then to the door. Also resumes after a restart
  // or reinstall. An assigned delivery never takes sharing away from another
  // delivery that is already on the way.
  useEffect(() => {
    if (!d || (d.status !== 'assigned' && d.status !== 'picked_up')) return;
    let cancelled = false;
    isTracking(d.id).then(async (on) => {
      if (on || cancelled) return;
      if (d.status === 'assigned' && (await trackingDeliveryId())) return;
      const result = await startTracking(d.id);
      if (cancelled) return;
      if (result === 'background_denied') {
        setNotice('Allow location "Always" in Settings so the customer can follow you while the app is in the background.');
      } else if (result === 'foreground_denied') {
        setNotice('Location is off, so the customer cannot see you on the map.');
      }
    });
    return () => {
      cancelled = true;
    };
  }, [d?.status, d?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Customer cancelled or delivery finished elsewhere: stop sharing location.
  useEffect(() => {
    if (d && (d.status === 'cancelled' || d.status === 'delivered')) {
      trackingDeliveryId().then((t) => {
        if (t === d.id) stopTracking();
      });
    }
  }, [d?.status, d?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Road route from the hub to the door (OSRM on OpenStreetMap roads).
  const hub = d ? { latitude: d.pickup_lat, longitude: d.pickup_lng } : null;
  const door = d ? { latitude: d.dropoff_lat, longitude: d.dropoff_lng } : null;
  const road = useRoadRoute(hub, door);

  // This phone, drawn as the scooter. Re-checks permission after pickup asks for it.
  const me = useDeviceLocation(Boolean(d) && d?.status !== 'delivered' && d?.status !== 'cancelled', d?.status);
  const meSmooth = useSmoothCoordinate(me ? { latitude: me.latitude, longitude: me.longitude } : null);

  useEffect(() => {
    if (!mapReady || !hub || !door) return;
    fitPoints(camera.current, [hub, door, ...(road?.coords ?? [])], { top: 120, right: 60, bottom: sheetHeight + 40, left: 60 });
  }, [d?.id, mapReady, sheetHeight, road?.coords.length]); // eslint-disable-line react-hooks/exhaustive-deps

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
      {/* Light map under the status bar: dark icons. */}
      <StatusBar style="dark" />
      <Map style={StyleSheet.absoluteFill} mapStyle={MAP_STYLE} logo={false} compass={false} onDidFinishLoadingStyle={() => setMapReady(true)} onDidFinishLoadingMap={() => setMapReady(true)}>
        <Camera ref={camera} initialViewState={{ center: [d.pickup_lng, d.pickup_lat], zoom: 12 }} />
        {hub && door ? (
          <GeoJSONSource id="road" data={{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: (road?.coords ?? [hub, door]).map(toLngLat) } }}>
            <Layer id="road-casing" type="line" paint={{ 'line-color': colors.bg, 'line-width': 7 }} layout={{ 'line-cap': 'round', 'line-join': 'round' }} />
            <Layer id="road-line" type="line" paint={{ 'line-color': colors.info, 'line-width': 3.5 }} layout={{ 'line-cap': 'round', 'line-join': 'round' }} />
          </GeoJSONSource>
        ) : null}
        <Marker id="pickup" lngLat={[d.pickup_lng, d.pickup_lat]}>
          <MapPin icon={Store} tint={colors.info} />
        </Marker>
        <Marker id="dropoff" lngLat={[d.dropoff_lng, d.dropoff_lat]}>
          <MapPin icon={Home} />
        </Marker>
        {meSmooth ? (
          <Marker id="me" lngLat={toLngLat(meSmooth)}>
            <DriverMarker heading={me?.heading} />
          </Marker>
        ) : null}
      </Map>

      <Pressable onPress={() => router.back()} style={[styles.back, { top: insets.top + space(2) }]} hitSlop={10}>
        <ChevronLeft size={22} color={colors.text} />
      </Pressable>

      <View onLayout={(e) => setSheetHeight(e.nativeEvent.layout.height)} style={[styles.sheet, shadow, { paddingBottom: insets.bottom + space(4) }]}>
        <View style={styles.grabber} />
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: space(4) }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Pill label={view.label} color={view.color} icon={view.icon} />
            <Txt variant="label" color={colors.faint}>
              {d.orders ? shortId(d.orders.id) : ''}
            </Txt>
          </Row>

          <Txt variant="title">{d.orders?.customer_name || 'Customer'}</Txt>
          {road ? (
            <Row style={{ gap: space(2), marginTop: -space(2) }}>
              <Clock size={14} color={colors.muted} />
              <Txt variant="label" color={colors.muted}>
                Hub to door {(road.distanceM / 1000).toFixed(1)} km, about {Math.max(1, Math.round(road.durationS / 60))} min
              </Txt>
            </Row>
          ) : null}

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

          {d.orders?.delivery_notes ? (
            <View style={styles.notes}>
              <StickyNote size={18} color={colors.warning} />
              <View style={{ flex: 1, gap: 2 }}>
                <Txt variant="caption" color={colors.warning}>
                  Instructions
                </Txt>
                <Txt>{d.orders.delivery_notes}</Txt>
              </View>
            </View>
          ) : null}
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
  notes: {
    flexDirection: 'row',
    gap: space(3),
    padding: space(4),
    borderRadius: radius.md,
    backgroundColor: colors.warning + '12',
    borderWidth: 1,
    borderColor: colors.warning + '40',
  },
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
