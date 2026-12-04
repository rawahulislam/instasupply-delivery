export type Role = 'customer' | 'driver';
export type OrderStatus =
  | 'pending_payment'
  | 'paid'
  | 'payment_review'
  | 'cancelled'
  | 'refund_pending'
  | 'refunded'
  | 'completed';
export type DeliveryStatus = 'unassigned' | 'assigned' | 'picked_up' | 'delivered' | 'cancelled';

export interface Profile {
  id: string;
  role: Role;
  full_name: string;
  is_available: boolean;
  push_token: string | null;
}

export interface Product {
  id: string;
  name: string;
  description: string;
  category: string;
  icon: string;
  price_cents: number;
  currency: string;
}

export interface OrderItem {
  id: number;
  product_name: string;
  quantity: number;
  unit_price_cents: number;
}

export interface Delivery {
  id: string;
  order_id: string;
  driver_id: string | null;
  driver_name: string | null;
  status: DeliveryStatus;
  pickup_address: string;
  pickup_lat: number;
  pickup_lng: number;
  dropoff_address: string;
  dropoff_lat: number;
  dropoff_lng: number;
  created_at: string;
  assigned_at: string | null;
  picked_up_at: string | null;
  delivered_at: string | null;
}

export interface Order {
  id: string;
  customer_name: string;
  status: OrderStatus;
  total_cents: number;
  currency: string;
  dropoff_address: string;
  dropoff_lat: number;
  dropoff_lng: number;
  delivery_notes?: string;
  last_error: string | null;
  created_at: string;
  paid_at: string | null;
  order_items?: OrderItem[];
  deliveries?: Delivery | Delivery[] | null;
}

export interface DriverLocation {
  delivery_id: string;
  lat: number;
  lng: number;
  heading: number | null;
  recorded_at: string;
}

export function one<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}
