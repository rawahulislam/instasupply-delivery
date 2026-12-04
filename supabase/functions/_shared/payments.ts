// Pure payment rules. No I/O, no Deno or Node APIs, so the same file runs in
// Edge Functions (Deno) and in Vitest (Node). Every money decision lives here.

export const CURRENCY = "cad";
export const MAX_QUANTITY_PER_LINE = 20;
export const MAX_LINES = 20;
export const MAX_ORDER_CENTS = 1_000_000; // $10,000 hard ceiling

export type OrderStatus =
  | "pending_payment"
  | "paid"
  | "payment_review"
  | "cancelled"
  | "refund_pending"
  | "refunded"
  | "completed";

export type DeliveryStatus = "unassigned" | "assigned" | "picked_up" | "delivered" | "cancelled";

export interface CatalogueProduct {
  id: string;
  name: string;
  price_cents: number;
  currency: string;
  active: boolean;
}

export interface PricedLine {
  productId: string;
  name: string;
  quantity: number;
  unitPriceCents: number;
  lineTotalCents: number;
}

export interface PricedCart {
  lines: PricedLine[];
  subtotalCents: number;
  totalCents: number;
  currency: string;
}

export class PaymentRuleError extends Error {
  constructor(public code: string, message: string) {
    super(message);
    this.name = "PaymentRuleError";
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

/**
 * Prices a cart using ONLY server-side catalogue prices. Anything the client
 * sends besides product ids and quantities is ignored. Duplicate lines are merged.
 */
export function priceCart(input: unknown, catalogue: CatalogueProduct[]): PricedCart {
  if (!Array.isArray(input) || input.length === 0) {
    throw new PaymentRuleError("empty_cart", "Your cart is empty.");
  }
  if (input.length > MAX_LINES) {
    throw new PaymentRuleError("too_many_lines", "Too many items in one order.");
  }

  const quantities = new Map<string, number>();
  for (const raw of input) {
    const line = raw as { productId?: unknown; quantity?: unknown };
    if (!isUuid(line?.productId)) {
      throw new PaymentRuleError("invalid_product", "Unknown product.");
    }
    const qty = line.quantity;
    if (typeof qty !== "number" || !Number.isInteger(qty) || qty < 1) {
      throw new PaymentRuleError("invalid_quantity", "Quantity must be a whole number of at least 1.");
    }
    quantities.set(line.productId, (quantities.get(line.productId) ?? 0) + qty);
  }

  const byId = new Map(catalogue.map((p) => [p.id, p]));
  const lines: PricedLine[] = [];
  for (const [productId, quantity] of quantities) {
    if (quantity > MAX_QUANTITY_PER_LINE) {
      throw new PaymentRuleError("invalid_quantity", `Maximum ${MAX_QUANTITY_PER_LINE} of each item.`);
    }
    const product = byId.get(productId);
    if (!product || !product.active) {
      throw new PaymentRuleError("invalid_product", "A product in your cart is no longer available.");
    }
    if (product.currency !== CURRENCY || !Number.isInteger(product.price_cents) || product.price_cents <= 0) {
      throw new PaymentRuleError("invalid_price", "A product has an invalid price.");
    }
    lines.push({
      productId,
      name: product.name,
      quantity,
      unitPriceCents: product.price_cents,
      lineTotalCents: product.price_cents * quantity,
    });
  }

  const subtotalCents = lines.reduce((sum, l) => sum + l.lineTotalCents, 0);
  const totalCents = subtotalCents; // no tax, fees or tips in this build (see PLAN.md)
  if (totalCents > MAX_ORDER_CENTS) {
    throw new PaymentRuleError("order_too_large", "Order total is above the allowed limit.");
  }
  return { lines, subtotalCents, totalCents, currency: CURRENCY };
}

export interface OrderSnapshot {
  id: string;
  status: OrderStatus;
  total_cents: number;
  currency: string;
  stripe_payment_intent_id: string | null;
}

export interface IntentSnapshot {
  id: string;
  amount_received: number;
  currency: string;
  metadata?: Record<string, string>;
}

export type PaymentSucceededDecision =
  | "confirm" // pending -> paid, create delivery
  | "duplicate" // already handled, do nothing
  | "refund" // customer cancelled while paying: give the money back
  | "review" // amounts or ids do not match: never mark paid
  | "unknown_order";

/** What to do when Stripe says a PaymentIntent succeeded. */
export function decidePaymentSucceeded(
  order: OrderSnapshot | null,
  intent: IntentSnapshot,
): PaymentSucceededDecision {
  if (!order) return "unknown_order";
  if (order.stripe_payment_intent_id !== intent.id) return "review";
  if (intent.metadata?.order_id && intent.metadata.order_id !== order.id) return "review";

  switch (order.status) {
    case "pending_payment":
      if (intent.amount_received !== order.total_cents) return "review";
      if (intent.currency.toLowerCase() !== order.currency.toLowerCase()) return "review";
      return "confirm";
    case "cancelled":
      return "refund";
    case "paid":
    case "completed":
    case "payment_review":
    case "refund_pending":
    case "refunded":
      return "duplicate";
  }
}

export type CancelDecision =
  | { action: "cancel_intent" }
  | { action: "refund" }
  | { action: "retry_refund" }
  | { action: "none"; reason: "already_cancelled" | "already_picked_up" | "delivered" | "under_review" };

/** What cancelling means for an order in its current state. */
export function decideCancel(order: OrderStatus, delivery: DeliveryStatus | null): CancelDecision {
  switch (order) {
    case "pending_payment":
      return { action: "cancel_intent" };
    case "paid":
      if (delivery === null || delivery === "unassigned" || delivery === "assigned") {
        return { action: "refund" };
      }
      return { action: "none", reason: delivery === "delivered" ? "delivered" : "already_picked_up" };
    case "refund_pending":
      return { action: "retry_refund" };
    case "cancelled":
    case "refunded":
      return { action: "none", reason: "already_cancelled" };
    case "completed":
      return { action: "none", reason: "delivered" };
    case "payment_review":
      return { action: "none", reason: "under_review" };
  }
}

/** Whether a charge.refunded event should mark the order refunded. */
export function shouldMarkRefunded(order: OrderSnapshot | null, amountRefunded: number): boolean {
  if (!order) return false;
  if (order.status !== "refund_pending" && order.status !== "cancelled") return false;
  return amountRefunded >= order.total_cents;
}

/** Stable idempotency keys so retries never charge or refund twice. */
export const idempotencyKeys = {
  paymentIntent: (orderId: string) => `pi-create-${orderId}`,
  refund: (orderId: string) => `refund-${orderId}`,
  cancelIntent: (orderId: string) => `pi-cancel-${orderId}`,
};

export function formatCents(cents: number, currency = CURRENCY): string {
  return new Intl.NumberFormat("en-CA", { style: "currency", currency: currency.toUpperCase() }).format(
    cents / 100,
  );
}
