import { router } from 'expo-router';
import { ChevronRight, ReceiptText } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { FlatList, RefreshControl, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Card, EmptyState, IconBadge, Pill, Row, Txt } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { money, orderStatusView, shortId, timeAgo } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { one, type Order } from '@/lib/types';
import { useRealtime } from '@/lib/useRealtime';
import { colors, space } from '@/theme';

export default function Orders() {
  const { profile } = useAuth();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const { data } = await supabase
      .from('orders')
      .select('id, customer_name, status, total_cents, currency, dropoff_address, dropoff_lat, dropoff_lng, last_error, created_at, paid_at, order_items(id, product_name, quantity, unit_price_cents), deliveries(id, status, driver_name)')
      .order('created_at', { ascending: false })
      .limit(50);
    setOrders((data as unknown as Order[]) ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useRealtime(profile ? `orders:${profile.id}` : null, [{ table: 'orders', filter: `customer_id=eq.${profile?.id}` }, { table: 'deliveries' }], load);

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.bg }}>
      <FlatList
        data={orders}
        keyExtractor={(o) => o.id}
        contentContainerStyle={{ padding: space(5), gap: space(3) }}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={colors.accent} />}
        ListHeaderComponent={<Txt variant="display" style={{ marginBottom: space(3) }}>Orders</Txt>}
        ListEmptyComponent={
          loading ? undefined : (
            <EmptyState icon={ReceiptText} title="No orders yet" body="Your orders and live deliveries will show up here." />
          )
        }
        renderItem={({ item }) => {
          const delivery = one(item.deliveries);
          const view = orderStatusView(item.status, delivery?.status);
          const count = (item.order_items ?? []).reduce((n, i) => n + i.quantity, 0);
          return (
            <Card onPress={() => router.push({ pathname: '/customer/order/[id]', params: { id: item.id } })}>
              <Row style={{ gap: space(4) }}>
                <IconBadge icon={view.icon} tint={view.color} />
                <View style={{ flex: 1, gap: 4 }}>
                  <Row style={{ justifyContent: 'space-between' }}>
                    <Txt variant="heading">{shortId(item.id)}</Txt>
                    <Txt variant="heading">{money(item.total_cents, item.currency)}</Txt>
                  </Row>
                  <Txt variant="label" color={colors.muted} style={{ fontWeight: '500' }}>
                    {count} {count === 1 ? 'item' : 'items'} · {timeAgo(item.created_at)}
                  </Txt>
                  <Pill label={view.label} color={view.color} />
                </View>
                <ChevronRight size={18} color={colors.faint} />
              </Row>
            </Card>
          );
        }}
      />
    </SafeAreaView>
  );
}
