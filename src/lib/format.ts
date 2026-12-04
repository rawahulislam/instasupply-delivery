import type { LucideIcon } from 'lucide-react-native';
import {
  Ban,
  CheckCircle2,
  Clock3,
  CreditCard,
  PackageCheck,
  RotateCcw,
  ShieldAlert,
  Truck,
  UserCheck,
} from 'lucide-react-native';

import { colors } from '@/theme';
import type { DeliveryStatus, OrderStatus } from './types';

export function money(cents: number, currency = 'cad') {
  return new Intl.NumberFormat('en-CA', { style: 'currency', currency: currency.toUpperCase() }).format(cents / 100);
}

export function shortId(id: string) {
  return `#${id.slice(0, 6).toUpperCase()}`;
}

export function timeAgo(iso: string) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString('en-CA', { month: 'short', day: 'numeric' });
}

type StatusView = { label: string; color: string; icon: LucideIcon };

/** One customer-facing status that combines the order and its delivery. */
export function orderStatusView(order: OrderStatus, delivery?: DeliveryStatus | null): StatusView {
  if (order === 'pending_payment') return { label: 'Awaiting payment', color: colors.warning, icon: CreditCard };
  if (order === 'payment_review') return { label: 'Payment review', color: colors.danger, icon: ShieldAlert };
  if (order === 'refund_pending') return { label: 'Refund pending', color: colors.info, icon: RotateCcw };
  if (order === 'refunded') return { label: 'Refunded', color: colors.muted, icon: RotateCcw };
  if (order === 'cancelled') return { label: 'Cancelled', color: colors.muted, icon: Ban };
  if (order === 'completed' || delivery === 'delivered') return { label: 'Delivered', color: colors.success, icon: CheckCircle2 };
  if (delivery === 'picked_up') return { label: 'On the way', color: colors.accent, icon: Truck };
  if (delivery === 'assigned') return { label: 'Driver assigned', color: colors.info, icon: UserCheck };
  return { label: 'Finding a driver', color: colors.info, icon: Clock3 };
}

export function deliveryStatusView(status: DeliveryStatus): StatusView {
  switch (status) {
    case 'assigned':
      return { label: 'Ready for pickup', color: colors.warning, icon: PackageCheck };
    case 'picked_up':
      return { label: 'On the way', color: colors.accent, icon: Truck };
    case 'delivered':
      return { label: 'Delivered', color: colors.success, icon: CheckCircle2 };
    case 'cancelled':
      return { label: 'Cancelled', color: colors.danger, icon: Ban };
    default:
      return { label: 'Unassigned', color: colors.muted, icon: Clock3 };
  }
}

/** Straight-line distance in km. */
export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Rough city ETA: 25 km/h average plus 2 minutes to hand over. */
export function etaMinutes(km: number) {
  return Math.max(1, Math.round((km / 25) * 60 + 2));
}
