import { describe, expect, it } from "vitest";
import {
  decideCancel,
  decidePaymentSucceeded,
  idempotencyKeys,
  MAX_QUANTITY_PER_LINE,
  type OrderSnapshot,
  PaymentRuleError,
  priceCart,
  shouldMarkRefunded,
} from "./payments.ts";

const COFFEE = { id: "11111111-1111-4111-8111-111111111111", name: "Coffee", price_cents: 1899, currency: "cad", active: true };
const CUPS = { id: "22222222-2222-4222-8222-222222222222", name: "Cups", price_cents: 1250, currency: "cad", active: true };
const RETIRED = { id: "33333333-3333-4333-8333-333333333333", name: "Old", price_cents: 500, currency: "cad", active: false };
const catalogue = [COFFEE, CUPS, RETIRED];

function expectRule(fn: () => unknown, code: string) {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(PaymentRuleError);
    expect((e as PaymentRuleError).code).toBe(code);
    return;
  }
  throw new Error(`expected PaymentRuleError ${code}`);
}

describe("priceCart", () => {
  it("prices from the catalogue, not the client", () => {
    const cart = priceCart(
      [{ productId: COFFEE.id, quantity: 2, price_cents: 1 }, { productId: CUPS.id, quantity: 1 }],
      catalogue,
    );
    expect(cart.subtotalCents).toBe(1899 * 2 + 1250);
    expect(cart.totalCents).toBe(cart.subtotalCents);
    expect(cart.currency).toBe("cad");
    expect(cart.lines.find((l) => l.productId === COFFEE.id)?.unitPriceCents).toBe(1899);
  });

  it("merges duplicate lines and applies the per-item limit to the merged quantity", () => {
    const cart = priceCart([{ productId: COFFEE.id, quantity: 3 }, { productId: COFFEE.id, quantity: 4 }], catalogue);
    expect(cart.lines).toHaveLength(1);
    expect(cart.lines[0].quantity).toBe(7);
    expectRule(
      () => priceCart([{ productId: COFFEE.id, quantity: 15 }, { productId: COFFEE.id, quantity: 6 }], catalogue),
      "invalid_quantity",
    );
  });

  it("rejects empty, malformed and oversized carts", () => {
    expectRule(() => priceCart([], catalogue), "empty_cart");
    expectRule(() => priceCart(null, catalogue), "empty_cart");
    expectRule(() => priceCart({ productId: COFFEE.id, quantity: 1 }, catalogue), "empty_cart");
    expectRule(() => priceCart(Array.from({ length: 21 }, () => ({ productId: COFFEE.id, quantity: 1 })), catalogue), "too_many_lines");
  });

  it.each([0, -1, 1.5, "2", Number.NaN, Number.POSITIVE_INFINITY, MAX_QUANTITY_PER_LINE + 1])(
    "rejects quantity %s",
    (quantity) => {
      expectRule(() => priceCart([{ productId: COFFEE.id, quantity }], catalogue), "invalid_quantity");
    },
  );

  it("rejects unknown, inactive and non-uuid products", () => {
    expectRule(() => priceCart([{ productId: "44444444-4444-4444-8444-444444444444", quantity: 1 }], catalogue), "invalid_product");
    expectRule(() => priceCart([{ productId: RETIRED.id, quantity: 1 }], catalogue), "invalid_product");
    expectRule(() => priceCart([{ productId: "' or 1=1 --", quantity: 1 }], catalogue), "invalid_product");
  });

  it("rejects a catalogue price in another currency or a bad price", () => {
    const usd = { ...COFFEE, currency: "usd" };
    expectRule(() => priceCart([{ productId: COFFEE.id, quantity: 1 }], [usd]), "invalid_price");
    const zero = { ...COFFEE, price_cents: 0 };
    expectRule(() => priceCart([{ productId: COFFEE.id, quantity: 1 }], [zero]), "invalid_price");
  });

  it("caps the order total", () => {
    const pricey = { ...COFFEE, price_cents: 99_999 };
    expectRule(() => priceCart([{ productId: COFFEE.id, quantity: 20 }], [pricey]), "order_too_large");
  });
});

describe("decidePaymentSucceeded", () => {
  const order: OrderSnapshot = {
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    status: "pending_payment",
    total_cents: 5048,
    currency: "cad",
    stripe_payment_intent_id: "pi_123",
  };
  const intent = { id: "pi_123", amount_received: 5048, currency: "cad", metadata: { order_id: order.id } };

  it("confirms a pending order when everything matches", () => {
    expect(decidePaymentSucceeded(order, intent)).toBe("confirm");
  });

  it("treats a repeated webhook as a duplicate", () => {
    for (const status of ["paid", "completed", "refund_pending", "refunded", "payment_review"] as const) {
      expect(decidePaymentSucceeded({ ...order, status }, intent)).toBe("duplicate");
    }
  });

  it("refunds when the customer cancelled while the payment was going through", () => {
    expect(decidePaymentSucceeded({ ...order, status: "cancelled" }, intent)).toBe("refund");
  });

  it("never confirms when amount, currency, intent id or order id do not match", () => {
    expect(decidePaymentSucceeded(order, { ...intent, amount_received: 1 })).toBe("review");
    expect(decidePaymentSucceeded(order, { ...intent, currency: "usd" })).toBe("review");
    expect(decidePaymentSucceeded(order, { ...intent, id: "pi_other" })).toBe("review");
    expect(decidePaymentSucceeded(order, { ...intent, metadata: { order_id: "someone-else" } })).toBe("review");
  });

  it("accepts upper-case currency from Stripe", () => {
    expect(decidePaymentSucceeded(order, { ...intent, currency: "CAD" })).toBe("confirm");
  });

  it("reports unknown orders", () => {
    expect(decidePaymentSucceeded(null, intent)).toBe("unknown_order");
  });
});

describe("decideCancel", () => {
  it("cancels the PaymentIntent before payment", () => {
    expect(decideCancel("pending_payment", null)).toEqual({ action: "cancel_intent" });
  });

  it("refunds a paid order until the driver picks it up", () => {
    expect(decideCancel("paid", null)).toEqual({ action: "refund" });
    expect(decideCancel("paid", "unassigned")).toEqual({ action: "refund" });
    expect(decideCancel("paid", "assigned")).toEqual({ action: "refund" });
  });

  it("does not allow cancelling after pickup or delivery", () => {
    expect(decideCancel("paid", "picked_up")).toEqual({ action: "none", reason: "already_picked_up" });
    expect(decideCancel("paid", "delivered")).toEqual({ action: "none", reason: "delivered" });
    expect(decideCancel("completed", "delivered")).toEqual({ action: "none", reason: "delivered" });
  });

  it("retries a refund that failed earlier and ignores finished cancellations", () => {
    expect(decideCancel("refund_pending", "cancelled")).toEqual({ action: "retry_refund" });
    expect(decideCancel("cancelled", null)).toEqual({ action: "none", reason: "already_cancelled" });
    expect(decideCancel("refunded", "cancelled")).toEqual({ action: "none", reason: "already_cancelled" });
  });

  it("leaves orders under review to support", () => {
    expect(decideCancel("payment_review", null)).toEqual({ action: "none", reason: "under_review" });
  });
});

describe("refunds and idempotency", () => {
  const order: OrderSnapshot = {
    id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    status: "refund_pending",
    total_cents: 3000,
    currency: "cad",
    stripe_payment_intent_id: "pi_9",
  };

  it("marks refunded only for full refunds of cancelled orders", () => {
    expect(shouldMarkRefunded(order, 3000)).toBe(true);
    expect(shouldMarkRefunded({ ...order, status: "cancelled" }, 3000)).toBe(true);
    expect(shouldMarkRefunded(order, 2999)).toBe(false);
    expect(shouldMarkRefunded({ ...order, status: "paid" }, 3000)).toBe(false);
    expect(shouldMarkRefunded(null, 3000)).toBe(false);
  });

  it("uses one stable key per order for each Stripe write", () => {
    expect(idempotencyKeys.paymentIntent(order.id)).toBe(idempotencyKeys.paymentIntent(order.id));
    expect(idempotencyKeys.refund(order.id)).not.toBe(idempotencyKeys.paymentIntent(order.id));
  });
});
