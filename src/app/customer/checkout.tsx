import { useStripe } from '@stripe/stripe-react-native';
import * as Crypto from 'expo-crypto';
import * as Location from 'expo-location';
import { router } from 'expo-router';
import { ChevronLeft, CreditCard, Crosshair, Home, Lock, MapPin, Plus, StickyNote } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Camera, type CameraRef, Map } from '@maplibre/maplibre-react-native';

import { MapPin as Pin } from '@/components/MapPin';
import { Banner, Button, Card, Divider, Field, Row, Screen, Txt } from '@/components/ui';
import { callFunction, errorMessage } from '@/lib/api';
import { useCart } from '@/lib/cart';
import { money } from '@/lib/format';
import { MAP_STYLE, moveCamera, toLngLat } from '@/lib/maps';
import { supabase } from '@/lib/supabase';
import type { Product } from '@/lib/types';
import { colors, radius, space } from '@/theme';

const TORONTO = { latitude: 43.6532, longitude: -79.3832 };
const QUICK_NOTES = ['Call on arrival', 'Leave at site trailer', 'Use the side gate', 'Forklift on site'];

type CreateOrderResponse = { orderId: string; clientSecret: string; totalCents: number; currency: string };

export default function Checkout() {
  const cart = useCart();
  const { initPaymentSheet, presentPaymentSheet } = useStripe();
  const [products, setProducts] = useState<Product[]>([]);
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [pin, setPin] = useState(TORONTO);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const camera = useRef<CameraRef>(null);
  // One key per checkout: a double tap or retry returns the same order and PaymentIntent.
  const checkoutKey = useRef(Crypto.randomUUID());

  useEffect(() => {
    supabase
      .from('products')
      .select('id, name, description, category, icon, price_cents, currency')
      .in('id', Object.keys(cart.quantities))
      .then(({ data }) => setProducts((data as Product[]) ?? []));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function useMyLocation() {
    setError(null);
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') {
      setError('Location permission was denied. Drag the pin instead.');
      return;
    }
    const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    const next = { latitude: loc.coords.latitude, longitude: loc.coords.longitude };
    setPin(next);
    moveCamera(() => camera.current?.flyTo({ center: toLngLat(next), zoom: 16, duration: 600 }));
    const [place] = await Location.reverseGeocodeAsync(next).catch(() => []);
    if (place) {
      const line = [place.streetNumber, place.street].filter(Boolean).join(' ');
      setAddress([line, place.city].filter(Boolean).join(', '));
    }
  }

  async function pay() {
    setBusy(true);
    setError(null);
    try {
      const order = await callFunction<CreateOrderResponse>('create-order', {
        idempotencyKey: checkoutKey.current,
        items: Object.entries(cart.quantities).map(([productId, quantity]) => ({ productId, quantity })),
        dropoff: { address, lat: pin.latitude, lng: pin.longitude },
        notes: notes.trim() || undefined,
      });

      const init = await initPaymentSheet({
        paymentIntentClientSecret: order.clientSecret,
        merchantDisplayName: 'InstaSupply',
        returnURL: 'instasupply://stripe-redirect',
        style: 'alwaysDark',
        appearance: {
          colors: {
            primary: colors.accent,
            background: colors.surface,
            componentBackground: colors.raised,
            componentBorder: colors.border,
            componentDivider: colors.border,
            primaryText: colors.text,
            secondaryText: colors.muted,
            placeholderText: colors.faint,
            icon: colors.muted,
          },
          shapes: { borderRadius: radius.md },
          primaryButton: { colors: { background: colors.accent, text: colors.onAccent } },
        },
      });
      if (init.error) throw init.error;

      const result = await presentPaymentSheet();
      if (result.error) {
        if (result.error.code !== 'Canceled') setError(result.error.message);
        return; // order stays pending; paying again reuses the same order
      }

      // Paid on the device. The order only becomes "paid" when our webhook hears from Stripe.
      cart.clear();
      checkoutKey.current = Crypto.randomUUID();
      router.replace({ pathname: '/customer/order/[id]', params: { id: order.orderId } });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const lines = products.filter((p) => cart.quantities[p.id]);
  const total = cart.totalCents(products);

  return (
    <Screen scroll>
      <Row style={{ gap: space(3), paddingVertical: space(4) }}>
        <Pressable onPress={() => router.back()} hitSlop={10} style={styles.back}>
          <ChevronLeft size={22} color={colors.text} />
        </Pressable>
        <Txt variant="title">Checkout</Txt>
      </Row>

      <View style={{ gap: space(5) }}>
        {error ? <Banner tone="danger" title="Payment not completed" body={error} /> : null}

        <View style={styles.mapWrap}>
          {/* The pin stays in the middle; the customer moves the map under it. */}
          <Map
            style={StyleSheet.absoluteFill}
            mapStyle={MAP_STYLE}
            logo={false}
            compass={false}
            onRegionDidChange={(e) => {
              const [longitude, latitude] = e.nativeEvent.center;
              setPin({ latitude, longitude });
            }}>
            <Camera ref={camera} initialViewState={{ center: toLngLat(TORONTO), zoom: 13 }} />
          </Map>
          <View pointerEvents="none" style={styles.centerPin}>
            <Pin icon={Home} />
          </View>
          <Pressable onPress={useMyLocation} style={styles.locate}>
            <Crosshair size={16} color={colors.onAccent} />
            <Txt variant="label" color={colors.onAccent}>
              Use my location
            </Txt>
          </Pressable>
        </View>

        <Field
          label="Delivery address"
          icon={MapPin}
          value={address}
          onChangeText={setAddress}
          placeholder="Unit, street, city"
          hint="Move the map until the pin is on the exact door."
        />

        <View style={{ gap: space(2) }}>
          <Field
            label="Instructions for the driver"
            icon={StickyNote}
            value={notes}
            onChangeText={setNotes}
            maxLength={280}
            multiline
            style={{ paddingVertical: space(3), textAlignVertical: 'top' }}
            placeholder="Gate code, where to drop, who to call"
          />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
            {QUICK_NOTES.map((q) => (
              <Pressable
                key={q}
                onPress={() => setNotes((n) => (n.includes(q) ? n : `${n.trim()}${n.trim() ? '. ' : ''}${q}`).slice(0, 280))}
                style={styles.quick}>
                <Plus size={12} color={colors.muted} strokeWidth={2.5} />
                <Txt variant="label" color={colors.muted}>
                  {q}
                </Txt>
              </Pressable>
            ))}
          </View>
        </View>

        <Card style={{ gap: space(3) }}>
          <Txt variant="caption" color={colors.muted}>
            Order summary
          </Txt>
          {lines.map((p) => (
            <Row key={p.id} style={{ justifyContent: 'space-between' }}>
              <Txt style={{ flex: 1 }} numberOfLines={1}>
                {cart.quantities[p.id]} x {p.name}
              </Txt>
              <Txt color={colors.muted}>{money(p.price_cents * (cart.quantities[p.id] ?? 0))}</Txt>
            </Row>
          ))}
          <Divider />
          <Row style={{ justifyContent: 'space-between' }}>
            <Txt variant="heading">Total</Txt>
            <Txt variant="title">{money(total)}</Txt>
          </Row>
        </Card>

        <Button
          title={`Pay ${money(total)}`}
          icon={CreditCard}
          onPress={pay}
          loading={busy}
          disabled={cart.count === 0 || address.trim().length < 5}
        />
        <Row style={{ gap: space(2), justifyContent: 'center' }}>
          <Lock size={14} color={colors.faint} />
          <Txt variant="label" color={colors.faint}>
            Stripe test mode. Card 4242 4242 4242 4242, any future date.
          </Txt>
        </Row>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  quick: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: space(3),
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  back: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mapWrap: {
    height: 220,
    borderRadius: radius.lg,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.border,
  },
  centerPin: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  locate: {
    position: 'absolute',
    right: space(3),
    bottom: space(3),
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.accent,
    borderRadius: radius.pill,
    paddingHorizontal: space(3),
    paddingVertical: space(2),
  },
});
