import { router, useLocalSearchParams } from 'expo-router';
import { ChevronLeft, Clock3, Home, Loader, Store, User, XCircle } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Camera, type CameraRef, GeoJSONSource, Layer, Map, Marker } from '@maplibre/maplibre-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DriverMarker } from '@/components/DriverMarker';
import { MapPin } from '@/components/MapPin';
import { Banner, Button, Divider, IconBadge, Pill, Row, Txt } from '@/components/ui';
import { callFunction, errorMessage } from '@/lib/api';
import { distanceKm, etaMinutes, money, orderStatusView, shortId } from '@/lib/format';
import { type Coord, fitPoints, MAP_STYLE, toLngLat } from '@/lib/maps';
import { supabase } from '@/lib/supabase';
import { type Delivery, type DriverLocation, one, type Order } from '@/lib/types';
import { useRealtime } from '@/lib/useRealtime';
import { useRoadRoute } from '@/lib/useRoadRoute';
import { useSmoothCoordinate } from '@/lib/useSmoothCoordinate';
import { colors, radius, shadow, space } from '@/theme';

const STEPS = ['Paid', 'Driver assigned', 'Picked up', 'Delivered'] as const;

function stepIndex(order: Order, delivery: Delivery | null) {
  if (order.status === 'completed' || delivery?.status === 'delivered') return 3;
  if (delivery?.status === 'picked_up') return 2;
  if (delivery?.status === 'assigned') return 1;
  if (order.status === 'paid') return 0;
  return -1;
}

export default function OrderTracking() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const camera = useRef<CameraRef>(null);
  const [mapReady, setMapReady] = useState(false);
  // Frame the pins in the part of the map the bottom sheet doesn't cover.
  const [sheetHeight, setSheetHeight] = useState(0);
  const [order, setOrder] = useState<Order | null>(null);
  const [location, setLocation] = useState<DriverLocation | null>(null);
  // The path driven from the hub so far (kept after delivery).
  const [route, setRoute] = useState<Coord[]>([]);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const delivery = one(order?.deliveries);

  const load = useCallback(async () => {
    const { data } = await supabase
      .from('orders')
      .select(
        'id, customer_name, status, total_cents, currency, dropoff_address, dropoff_lat, dropoff_lng, last_error, created_at, paid_at, order_items(id, product_name, quantity, unit_price_cents), deliveries(*)',
      )
      .eq('id', id)
      .maybeSingle();
    setOrder((data as unknown as Order) ?? null);
    const d = one((data as unknown as Order | null)?.deliveries);
    if (d) {
      const { data: loc } = await supabase.from('delivery_locations').select('*').eq('delivery_id', d.id).maybeSingle();
      setLocation((loc as DriverLocation) ?? null);
      const { data: points } = await supabase
        .from('delivery_route_points')
        .select('lat, lng')
        .eq('delivery_id', d.id)
        .order('recorded_at');
      setRoute((points ?? []).map((p) => ({ latitude: p.lat, longitude: p.lng })));
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  // Order + delivery status changes.
  useRealtime(`order:${id}`, [{ table: 'orders', filter: `id=eq.${id}` }, { table: 'deliveries', filter: `order_id=eq.${id}` }], load);

  // Driver position, once a delivery exists.
  useRealtime(delivery ? `loc:${delivery.id}` : null, delivery ? [{ table: 'delivery_locations', filter: `delivery_id=eq.${delivery.id}` }] : [], (p) => {
    if (p.new && typeof p.new === 'object' && 'lat' in p.new) {
      const next = p.new as DriverLocation;
      setLocation(next);
      if (delivery?.status === 'picked_up') setRoute((r) => [...r, { latitude: next.lat, longitude: next.lng }]);
    }
  });

  const driver = useSmoothCoordinate(location ? { latitude: location.lat, longitude: location.lng } : null);
  const dropoff = order ? { latitude: order.dropoff_lat, longitude: order.dropoff_lng } : null;
  const pickup = delivery ? { latitude: delivery.pickup_lat, longitude: delivery.pickup_lng } : null;

  // Road route still to drive: from the driver once picked up, else from the hub.
  const onTheWay = delivery?.status === 'picked_up';
  const routeFrom = onTheWay && location ? { latitude: location.lat, longitude: location.lng } : pickup;
  const road = useRoadRoute(delivery && delivery.status !== 'cancelled' ? routeFrom : null, dropoff);
  const showPlanned = Boolean(routeFrom && dropoff) && (delivery?.status === 'assigned' || onTheWay || (delivery?.status === 'delivered' && route.length < 2));
  const planned = road?.coords ?? (routeFrom && dropoff ? [routeFrom, dropoff] : []);

  // Keep everything important in view.
  useEffect(() => {
    if (!mapReady) return;
    const points = [dropoff, pickup, driver, ...route, ...(road?.coords ?? [])].filter(Boolean) as Coord[];
    fitPoints(camera.current, points, { top: 120, right: 60, bottom: sheetHeight + 40, left: 60 });
  }, [order?.id, delivery?.status, location?.delivery_id, mapReady, sheetHeight, route.length > 1, road?.coords.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const eta = useMemo(() => {
    if (!location || !order || !onTheWay) return null;
    if (road) return Math.max(1, Math.round(road.durationS / 60));
    return etaMinutes(distanceKm({ lat: location.lat, lng: location.lng }, { lat: order.dropoff_lat, lng: order.dropoff_lng }));
  }, [location, order, onTheWay, road]);

  function confirmCancel() {
    if (!order) return;
    const paid = order.status === 'paid';
    Alert.alert(
      'Cancel this order?',
      paid ? 'You will get a full refund to your card. Refunds take 5 to 10 business days.' : 'Your card will not be charged.',
      [
        { text: 'Keep order', style: 'cancel' },
        { text: 'Cancel order', style: 'destructive', onPress: cancel },
      ],
    );
  }

  async function cancel() {
    setCancelling(true);
    setError(null);
    try {
      await callFunction('cancel-order', { orderId: id });
      await load();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setCancelling(false);
    }
  }

  if (!order) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  const view = orderStatusView(order.status, delivery?.status);
  const step = stepIndex(order, delivery);
  const canCancel =
    order.status === 'pending_payment' ||
    order.status === 'refund_pending' ||
    (order.status === 'paid' && (!delivery || delivery.status === 'unassigned' || delivery.status === 'assigned'));
  const headline =
    eta != null
      ? `Arriving in ${eta} min`
      : delivery?.status === 'assigned' && location
        ? 'Driver is heading to the hub'
        : order.status === 'pending_payment'
        ? 'Confirming payment'
        : view.label;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {/* Light map under the status bar: dark icons. */}
      <StatusBar style="dark" />
      <Map style={StyleSheet.absoluteFill} mapStyle={MAP_STYLE} logo={false} compass={false} onDidFinishLoadingStyle={() => setMapReady(true)} onDidFinishLoadingMap={() => setMapReady(true)}>
        <Camera ref={camera} initialViewState={{ center: [order.dropoff_lng, order.dropoff_lat], zoom: 13 }} />
        {route.length > 1 ? (
          // The path actually driven: solid, with a dark casing.
          <GeoJSONSource id="driven" data={{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: route.map(toLngLat) } }}>
            <Layer id="driven-casing" type="line" paint={{ 'line-color': colors.bg, 'line-width': 8 }} layout={{ 'line-cap': 'round', 'line-join': 'round' }} />
            <Layer id="driven-line" type="line" paint={{ 'line-color': colors.accent, 'line-width': 4 }} layout={{ 'line-cap': 'round', 'line-join': 'round' }} />
          </GeoJSONSource>
        ) : null}
        {showPlanned ? (
          // Road route (OSRM) still to drive; dashed. Straight line only if routing is unavailable.
          <GeoJSONSource id="planned" data={{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: planned.map(toLngLat) } }}>
            <Layer id="planned-casing" type="line" paint={{ 'line-color': colors.bg, 'line-width': 7 }} layout={{ 'line-cap': 'round', 'line-join': 'round' }} />
            <Layer
              id="planned-line"
              type="line"
              paint={{ 'line-color': onTheWay ? colors.accent : colors.info, 'line-width': 3.5, 'line-dasharray': [1.5, 1.5] }}
              layout={{ 'line-cap': 'round', 'line-join': 'round' }}
            />
          </GeoJSONSource>
        ) : null}
        {pickup ? (
          <Marker id="pickup" lngLat={toLngLat(pickup)}>
            <MapPin icon={Store} tint={colors.info} />
          </Marker>
        ) : null}
        {dropoff ? (
          <Marker id="dropoff" lngLat={toLngLat(dropoff)}>
            <MapPin icon={Home} tint={colors.text} />
          </Marker>
        ) : null}
        {driver ? (
          <Marker id="driver" lngLat={toLngLat(driver)}>
            <DriverMarker heading={location?.heading} />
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
              {shortId(order.id)}
            </Txt>
          </Row>

          <View style={{ gap: 4 }}>
            <Txt variant="title">{headline}</Txt>
            <Txt color={colors.muted} numberOfLines={1}>
              {order.dropoff_address}
            </Txt>
          </View>

          {order.status === 'pending_payment' ? (
            <Banner
              tone="info"
              icon={Loader}
              title="Waiting for Stripe"
              body={order.last_error ?? 'Your order is confirmed as soon as Stripe tells our server the payment went through.'}
            />
          ) : null}
          {order.status === 'payment_review' ? (
            <Banner tone="danger" title="Payment under review" body="Something did not match. You have not been sent anything yet; support will contact you." />
          ) : null}
          {order.status === 'refund_pending' && order.last_error ? (
            <Banner tone="warning" title="Refund retry needed" body="Tap Cancel order again to retry the refund." />
          ) : null}
          {error ? <Banner tone="danger" title="Could not cancel" body={error} /> : null}

          {step >= 0 ? (
            <View style={{ gap: space(2) }}>
              <View style={styles.track}>
                {STEPS.map((s, i) => (
                  <View key={s} style={[styles.segment, { backgroundColor: i <= step ? colors.accent : colors.border }]} />
                ))}
              </View>
              <Row style={{ justifyContent: 'space-between' }}>
                {STEPS.map((s, i) => (
                  <Txt key={s} variant="label" color={i <= step ? colors.text : colors.faint} style={{ fontSize: 11 }}>
                    {s}
                  </Txt>
                ))}
              </Row>
            </View>
          ) : null}

          {delivery?.driver_name ? (
            <Row style={{ gap: space(3) }}>
              <IconBadge icon={User} />
              <View style={{ flex: 1 }}>
                <Txt variant="heading">{delivery.driver_name}</Txt>
                <Txt variant="label" color={colors.muted} style={{ fontWeight: '500' }}>
                  Your driver
                </Txt>
              </View>
              {delivery.status === 'picked_up' && !location ? (
                <Pill label="Locating" color={colors.muted} icon={Clock3} />
              ) : null}
            </Row>
          ) : null}

          <Divider />
          {(order.order_items ?? []).map((item) => (
            <Row key={item.id} style={{ justifyContent: 'space-between' }}>
              <Txt style={{ flex: 1 }} numberOfLines={1}>
                {item.quantity} x {item.product_name}
              </Txt>
              <Txt color={colors.muted}>{money(item.unit_price_cents * item.quantity, order.currency)}</Txt>
            </Row>
          ))}
          <Row style={{ justifyContent: 'space-between' }}>
            <Txt variant="heading">Total</Txt>
            <Txt variant="heading">{money(order.total_cents, order.currency)}</Txt>
          </Row>

          {canCancel ? (
            <Button title="Cancel order" kind="danger" icon={XCircle} onPress={confirmCancel} loading={cancelling} />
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
    maxHeight: '58%',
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
  track: { flexDirection: 'row', gap: 6 },
  segment: { flex: 1, height: 6, borderRadius: 3 },
});
