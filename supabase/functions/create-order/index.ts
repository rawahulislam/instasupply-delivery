// POST /create-order
// Body: { items: [{ productId, quantity }], dropoff: { address, lat, lng }, notes?, idempotencyKey }
// Returns: { orderId, clientSecret, totalCents, currency }
//
// Prices come from the database only. The order starts as pending_payment and
// is confirmed later by the Stripe webhook, never by the app.

import { admin, requireCaller, stripe } from "../_shared/clients.ts";
import { HttpError, json, readJson, serve } from "../_shared/http.ts";
import { idempotencyKeys, isUuid, priceCart } from "../_shared/payments.ts";

const MAX_ORDERS_PER_10_MIN = 10;

serve(async (req) => {
  const caller = await requireCaller(req, "customer");
  const body = await readJson(req);

  if (!isUuid(body.idempotencyKey)) {
    throw new HttpError(400, "bad_request", "Missing checkout key.");
  }
  const dropoff = parseDropoff(body.dropoff);
  const notes = parseNotes(body.notes);

  // Same checkout key: hand back the same order and PaymentIntent (double tap, retry).
  const { data: existing } = await admin
    .from("orders")
    .select("id, status, total_cents, currency, stripe_payment_intent_id")
    .eq("customer_id", caller.id)
    .eq("idempotency_key", body.idempotencyKey)
    .maybeSingle();
  if (existing) {
    if (existing.status !== "pending_payment" || !existing.stripe_payment_intent_id) {
      throw new HttpError(409, "checkout_finished", "This checkout has already finished.");
    }
    const intent = await stripe.paymentIntents.retrieve(existing.stripe_payment_intent_id);
    return json({
      orderId: existing.id,
      clientSecret: intent.client_secret,
      totalCents: existing.total_cents,
      currency: existing.currency,
    });
  }

  const since = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  const { count } = await admin
    .from("orders")
    .select("id", { count: "exact", head: true })
    .eq("customer_id", caller.id)
    .gte("created_at", since);
  if ((count ?? 0) >= MAX_ORDERS_PER_10_MIN) {
    throw new HttpError(429, "rate_limited", "Too many orders. Please wait a few minutes.");
  }

  const { data: catalogue, error: catError } = await admin
    .from("products")
    .select("id, name, price_cents, currency, active");
  if (catError) throw catError;
  const cart = priceCart(body.items, catalogue ?? []);

  const { data: order, error: orderError } = await admin
    .from("orders")
    .insert({
      customer_id: caller.id,
      customer_name: caller.fullName,
      subtotal_cents: cart.subtotalCents,
      total_cents: cart.totalCents,
      currency: cart.currency,
      idempotency_key: body.idempotencyKey,
      dropoff_address: dropoff.address,
      dropoff_lat: dropoff.lat,
      dropoff_lng: dropoff.lng,
      delivery_notes: notes,
    })
    .select("id")
    .single();
  if (orderError) {
    if (orderError.code === "23505") throw new HttpError(409, "duplicate", "Checkout already started.");
    throw orderError;
  }

  const { error: itemsError } = await admin.from("order_items").insert(
    cart.lines.map((l) => ({
      order_id: order.id,
      product_id: l.productId,
      product_name: l.name,
      quantity: l.quantity,
      unit_price_cents: l.unitPriceCents,
    })),
  );
  if (itemsError) {
    await admin.from("orders").delete().eq("id", order.id);
    throw itemsError;
  }

  try {
    const intent = await stripe.paymentIntents.create(
      {
        amount: cart.totalCents,
        currency: cart.currency,
        automatic_payment_methods: { enabled: true },
        metadata: { order_id: order.id, customer_id: caller.id },
        description: `InstaSupply order ${order.id.slice(0, 8)}`,
      },
      { idempotencyKey: idempotencyKeys.paymentIntent(order.id) },
    );

    await admin
      .from("orders")
      .update({ stripe_payment_intent_id: intent.id })
      .eq("id", order.id)
      .eq("status", "pending_payment");

    return json({
      orderId: order.id,
      clientSecret: intent.client_secret,
      totalCents: cart.totalCents,
      currency: cart.currency,
    });
  } catch (e) {
    console.error("payment intent failed", e);
    await admin
      .from("orders")
      .update({ status: "cancelled", cancelled_at: new Date().toISOString(), last_error: "payment setup failed" })
      .eq("id", order.id)
      .eq("status", "pending_payment");
    throw new HttpError(502, "payment_unavailable", "Payments are unavailable right now. You were not charged.");
  }
});

// Optional free text for the driver. Control characters are dropped; capped at 280.
function parseNotes(value: unknown): string {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") throw new HttpError(400, "bad_request", "Delivery notes must be text.");
  // deno-lint-ignore no-control-regex
  const clean = value.replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, "").trim();
  if (clean.length > 280) throw new HttpError(400, "bad_request", "Delivery notes are limited to 280 characters.");
  return clean;
}

function parseDropoff(value: unknown): { address: string; lat: number; lng: number } {
  const d = value as { address?: unknown; lat?: unknown; lng?: unknown } | null;
  const address = typeof d?.address === "string" ? d.address.trim() : "";
  const lat = d?.lat;
  const lng = d?.lng;
  if (address.length < 5 || address.length > 200) {
    throw new HttpError(400, "bad_address", "Enter a delivery address (5 to 200 characters).");
  }
  if (typeof lat !== "number" || typeof lng !== "number" || !Number.isFinite(lat) || !Number.isFinite(lng) ||
    Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    throw new HttpError(400, "bad_location", "Set the delivery location on the map.");
  }
  return { address, lat, lng };
}
