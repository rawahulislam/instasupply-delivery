import { router, useFocusEffect } from 'expo-router';
import { setStatusBarStyle } from 'expo-status-bar';
import * as Haptics from 'expo-haptics';
import { ArrowRight, MapPin, Minus, Plus, Radar, RotateCcw, Search, ShieldCheck, ShoppingBag, Timer, X } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Logo } from '@/components/Logo';
import { categoryStyle, productIcon } from '@/components/ProductIcon';
import { Banner, EmptyState, Row, Txt } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useCart } from '@/lib/cart';
import { money } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import type { Product } from '@/lib/types';
import { colors, radius, shadow, space, type } from '@/theme';

type LastOrder = { id: string; order_items: { product_id: string; product_name: string; quantity: number }[] };

// Full-width "Add" that becomes - qty + once the item is in the cart.
function AddControl({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const set = (n: number) => {
    Haptics.selectionAsync().catch(() => {});
    onChange(n);
  };
  if (value === 0) {
    return (
      <Pressable accessibilityLabel="Add to cart" onPress={() => set(1)} style={({ pressed }) => [styles.add, pressed && { opacity: 0.85 }]}>
        <Plus size={16} color={colors.onInk} strokeWidth={2.75} />
        <Txt variant="label" color={colors.onInk}>
          Add
        </Txt>
      </Pressable>
    );
  }
  return (
    <Row style={{ ...styles.add, ...styles.qty }}>
      <Pressable accessibilityLabel="Remove one" onPress={() => set(value - 1)} hitSlop={8} style={styles.qtyBtn}>
        <Minus size={16} color={colors.accent} strokeWidth={2.75} />
      </Pressable>
      <Txt variant="heading">{value}</Txt>
      <Pressable accessibilityLabel="Add one" disabled={value >= 20} onPress={() => set(value + 1)} hitSlop={8} style={[styles.qtyBtn, value >= 20 && { opacity: 0.35 }]}>
        <Plus size={16} color={colors.accent} strokeWidth={2.75} />
      </Pressable>
    </Row>
  );
}

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

export default function Shop() {
  const { profile } = useAuth();
  const cart = useCart();
  const insets = useSafeAreaInsets();
  const [products, setProducts] = useState<Product[]>([]);
  const [lastOrder, setLastOrder] = useState<LastOrder | null>(null);
  const [category, setCategory] = useState('All');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const [{ data, error: e }, { data: last }] = await Promise.all([
      supabase.from('products').select('id, name, description, category, icon, price_cents, currency').order('sort'),
      supabase
        .from('orders')
        .select('id, order_items(product_id, product_name, quantity)')
        .eq('status', 'completed')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);
    if (e) setError(e.message);
    else {
      setError(null);
      setProducts(data as Product[]);
    }
    setLastOrder((last as LastOrder | null) ?? null);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Light status bar icons over the black header, only while this tab is shown.
  useFocusEffect(
    useCallback(() => {
      setStatusBarStyle('light');
      return () => setStatusBarStyle('dark');
    }, []),
  );

  const categories = useMemo(() => ['All', ...Array.from(new Set(products.map((p) => p.category)))], [products]);
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return products.filter(
      (p) =>
        (category === 'All' || p.category === category) &&
        (!q || `${p.name} ${p.description} ${p.category}`.toLowerCase().includes(q)),
    );
  }, [products, category, query]);

  // Only items still in the catalogue can be bought again.
  const reorderable = (lastOrder?.order_items ?? []).filter((i) => products.some((p) => p.id === i.product_id));
  function buyAgain() {
    for (const item of reorderable) cart.setQuantity(item.product_id, Math.min(20, (cart.quantities[item.product_id] ?? 0) + item.quantity));
  }

  const firstName = profile?.full_name.split(' ')[0] || 'there';

  const header = (
    <View>
      <View style={[styles.hero, { paddingTop: insets.top + space(4) }]}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Logo size={26} />
          <Row style={styles.deliverTo}>
            <MapPin size={13} color={colors.accent} />
            <Txt variant="label" color={colors.onInk}>
              Toronto, GTA
            </Txt>
          </Row>
        </Row>
        <View style={{ gap: 4, marginTop: space(6) }}>
          <Txt variant="label" color={colors.inkMuted}>
            {greeting()}, {firstName}
          </Txt>
          <Txt variant="display" color={colors.onInk}>
            What does the site need today?
          </Txt>
        </View>
        <Row style={styles.search}>
          <Search size={18} color={colors.muted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search lumber, drywall, wire..."
            placeholderTextColor={colors.faint}
            selectionColor={colors.accent}
            returnKeyType="search"
            style={[type.body, { flex: 1, color: colors.text, paddingVertical: 0 }]}
          />
          {query ? (
            <Pressable accessibilityLabel="Clear search" onPress={() => setQuery('')} hitSlop={10}>
              <X size={18} color={colors.muted} />
            </Pressable>
          ) : null}
        </Row>
      </View>

      <View style={{ gap: space(5), paddingHorizontal: space(5), paddingTop: space(5), paddingBottom: space(3) }}>
        <Row style={styles.promise}>
          {[
            { icon: Timer, label: 'About 1 hour' },
            { icon: Radar, label: 'Live tracking' },
            { icon: ShieldCheck, label: 'Pay on confirm' },
          ].map(({ icon: Icon, label }, i) => (
            <View key={label} style={[styles.promiseItem, i > 0 && styles.promiseDivider]}>
              <Icon size={18} color={colors.accent} strokeWidth={2.25} />
              <Txt variant="label" numberOfLines={1} style={{ fontSize: 12 }}>
                {label}
              </Txt>
            </View>
          ))}
        </Row>

        {error ? <Banner tone="danger" title="Could not load products" body={error} /> : null}

        {reorderable.length && !query ? (
          <Pressable onPress={buyAgain} style={({ pressed }) => [styles.reorder, pressed && { opacity: 0.85 }]}>
            <View style={styles.reorderIcon}>
              <RotateCcw size={18} color={colors.accent} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Txt variant="heading">Buy again</Txt>
              <Txt variant="label" color={colors.muted} numberOfLines={1} style={{ fontWeight: '500' }}>
                {reorderable.map((i) => `${i.quantity} x ${i.product_name}`).join(', ')}
              </Txt>
            </View>
            <Txt variant="label" color={colors.accent}>
              Add all
            </Txt>
          </Pressable>
        ) : null}

        <FlatList
          horizontal
          data={categories}
          keyExtractor={(c) => c}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: space(2), paddingRight: space(5) }}
          style={{ marginRight: -space(5) }}
          renderItem={({ item }) => {
            const active = item === category;
            const { icon: Icon } = categoryStyle(item);
            return (
              <Pressable onPress={() => setCategory(item)} style={[styles.chip, active && styles.chipActive]}>
                <Icon size={14} color={active ? colors.onInk : colors.muted} strokeWidth={2.25} />
                <Txt variant="label" color={active ? colors.onInk : colors.text}>
                  {item}
                </Txt>
              </Pressable>
            );
          }}
        />
      </View>
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <FlatList
        data={visible}
        keyExtractor={(p) => p.id}
        numColumns={2}
        columnWrapperStyle={{ gap: space(3), paddingHorizontal: space(5) }}
        contentContainerStyle={{ paddingBottom: space(32), gap: space(3) }}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={colors.accent} progressViewOffset={insets.top} />}
        ListHeaderComponent={header}
        ListEmptyComponent={
          loading ? undefined : <EmptyState icon={Search} title="Nothing found" body={`No products match "${query}". Try another word or category.`} />
        }
        renderItem={({ item }) => {
          const cat = categoryStyle(item.category);
          const Icon = productIcon(item.icon);
          const qty = cart.quantities[item.id] ?? 0;
          return (
            <View style={[styles.product, qty > 0 && { borderColor: colors.accent }]}>
              <View style={[styles.tile, { backgroundColor: cat.bg }]}>
                <Icon size={34} color={cat.tint} strokeWidth={1.75} />
                <Txt variant="caption" color={cat.tint} style={styles.tileTag}>
                  {item.category}
                </Txt>
              </View>
              <View style={{ gap: 2, flex: 1 }}>
                <Txt variant="heading" numberOfLines={2} style={{ fontSize: 14, lineHeight: 19 }}>
                  {item.name}
                </Txt>
                <Txt variant="label" color={colors.muted} numberOfLines={1} style={{ fontWeight: '500', fontSize: 12 }}>
                  {item.description}
                </Txt>
              </View>
              <Txt variant="heading">{money(item.price_cents, item.currency)}</Txt>
              <AddControl value={qty} onChange={(n) => cart.setQuantity(item.id, n)} />
            </View>
          );
        }}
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
            <Txt variant="caption" color={colors.inkMuted}>
              Cart total
            </Txt>
            <Txt variant="heading" color={colors.onInk}>
              {money(cart.totalCents(products))}
            </Txt>
          </View>
          <Row style={{ gap: space(2) }}>
            <Txt variant="heading" color={colors.onInk}>
              Checkout
            </Txt>
            <ArrowRight size={18} color={colors.onInk} />
          </Row>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  hero: {
    backgroundColor: colors.ink,
    paddingHorizontal: space(5),
    paddingBottom: space(6),
    borderBottomLeftRadius: radius.xl,
    borderBottomRightRadius: radius.xl,
  },
  deliverTo: {
    gap: 6,
    paddingHorizontal: space(3),
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  search: {
    gap: space(3),
    marginTop: space(5),
    height: 50,
    paddingHorizontal: space(4),
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  promise: {
    paddingVertical: space(3),
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  promiseItem: { flex: 1, alignItems: 'center', gap: 6, paddingHorizontal: space(1) },
  promiseDivider: { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: colors.border },
  reorder: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(3),
    padding: space(3),
    paddingRight: space(4),
    borderRadius: radius.lg,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: colors.accent + '40',
  },
  reorderIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: space(4),
    paddingVertical: space(2),
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipActive: { backgroundColor: colors.ink, borderColor: colors.ink },
  product: {
    flex: 1,
    maxWidth: '50%',
    gap: space(2),
    padding: space(3),
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  tile: {
    height: 104,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: space(1),
  },
  tileTag: { position: 'absolute', left: space(2), bottom: space(2), fontSize: 9, letterSpacing: 0.8 },
  add: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 38,
    borderRadius: radius.sm,
    backgroundColor: colors.ink,
    marginTop: space(1),
  },
  qty: { justifyContent: 'space-between', backgroundColor: colors.accentSoft, paddingHorizontal: space(1) },
  qtyBtn: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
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
    backgroundColor: colors.ink,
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
});
