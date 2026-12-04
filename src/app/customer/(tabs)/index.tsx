import { router } from 'expo-router';
import { ArrowRight, MapPin, ShoppingBag } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { productIcon } from '@/components/ProductIcon';
import { Banner, Card, IconBadge, Row, Stepper, Txt } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useCart } from '@/lib/cart';
import { money } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import type { Product } from '@/lib/types';
import { colors, radius, shadow, space, type } from '@/theme';

export default function Shop() {
  const { profile } = useAuth();
  const cart = useCart();
  const [products, setProducts] = useState<Product[]>([]);
  const [category, setCategory] = useState('All');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    const { data, error: e } = await supabase
      .from('products')
      .select('id, name, description, category, icon, price_cents, currency')
      .order('sort');
    if (e) setError(e.message);
    else {
      setError(null);
      setProducts(data as Product[]);
    }
    setLoading(false);
  }

  useEffect(() => {
    load();
  }, []);

  const categories = useMemo(() => ['All', ...Array.from(new Set(products.map((p) => p.category)))], [products]);
  const visible = category === 'All' ? products : products.filter((p) => p.category === category);
  const firstName = profile?.full_name.split(' ')[0] || 'there';

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.bg }}>
      <FlatList
        data={visible}
        keyExtractor={(p) => p.id}
        contentContainerStyle={{ paddingHorizontal: space(5), paddingBottom: space(32), gap: space(3) }}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={colors.accent} />}
        ListHeaderComponent={
          <View style={{ gap: space(5), paddingTop: space(4), paddingBottom: space(2) }}>
            <Row style={{ gap: space(2) }}>
              <MapPin size={14} color={colors.accent} />
              <Txt variant="caption" color={colors.muted}>
                Delivering in Toronto
              </Txt>
            </Row>
            <View style={{ gap: 4 }}>
              <Txt variant="display">Hi, {firstName}</Txt>
              <Txt color={colors.muted}>Restaurant supplies, delivered in under an hour.</Txt>
            </View>
            {error ? <Banner tone="danger" title="Could not load products" body={error} /> : null}
            <FlatList
              horizontal
              data={categories}
              keyExtractor={(c) => c}
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: space(2) }}
              renderItem={({ item }) => {
                const active = item === category;
                return (
                  <Pressable onPress={() => setCategory(item)} style={[styles.chip, active && styles.chipActive]}>
                    <Txt variant="label" color={active ? colors.onAccent : colors.muted}>
                      {item}
                    </Txt>
                  </Pressable>
                );
              }}
            />
          </View>
        }
        renderItem={({ item }) => (
          <Card style={styles.product}>
            <IconBadge icon={productIcon(item.icon)} size={52} />
            <View style={{ flex: 1, gap: 2 }}>
              <Txt variant="heading" numberOfLines={1}>
                {item.name}
              </Txt>
              <Txt variant="label" color={colors.muted} numberOfLines={1} style={{ fontWeight: '500' }}>
                {item.description}
              </Txt>
              <Txt variant="heading" color={colors.accent} style={{ marginTop: 4 }}>
                {money(item.price_cents, item.currency)}
              </Txt>
            </View>
            <Stepper value={cart.quantities[item.id] ?? 0} onChange={(n) => cart.setQuantity(item.id, n)} />
          </Card>
        )}
      />

      {cart.count > 0 ? (
        <Pressable onPress={() => router.push('/customer/checkout')} style={[styles.cartBar, shadow]}>
          <View style={styles.cartCount}>
            <ShoppingBag size={18} color={colors.onAccent} />
            <Txt variant="label" color={colors.onAccent}>
              {cart.count}
            </Txt>
          </View>
          <View style={{ flex: 1 }}>
            <Txt variant="caption" color={colors.muted}>
              Cart total
            </Txt>
            <Txt variant="heading">{money(cart.totalCents(products))}</Txt>
          </View>
          <Row style={{ gap: space(2) }}>
            <Txt variant="heading" color={colors.accent}>
              Checkout
            </Txt>
            <ArrowRight size={18} color={colors.accent} />
          </Row>
        </Pressable>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  chip: {
    paddingHorizontal: space(4),
    paddingVertical: space(2),
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  product: { flexDirection: 'row', alignItems: 'center', gap: space(4) },
  cartBar: {
    position: 'absolute',
    left: space(4),
    right: space(4),
    bottom: space(4),
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(4),
    padding: space(3),
    paddingRight: space(5),
    borderRadius: radius.xl,
    backgroundColor: colors.raised,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cartCount: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.accent,
    borderRadius: radius.lg,
    paddingHorizontal: space(3),
    height: 44,
  },
  price: { ...type.heading },
});
