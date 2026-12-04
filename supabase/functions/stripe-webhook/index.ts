// POST /stripe-webhook  (verify_jwt = false; Stripe signature is checked instead)
//
// The ONLY place an order becomes paid. Each event is recorded by id, so a
// retried or duplicated event is processed at most once. State changes are
// conditional updates, so out-of-order events cannot move an order backwards.

import type Stripe from "stripe";
import { admin, stripe, stripeCrypto, stripeWebhookSecret } from "../_shared/clients.ts";
import { fail, json } from "../_shared/http.ts";
import {
  decidePaymentSucceeded,
  idempotencyKeys,
  type OrderSnapshot,
  shouldMarkRefunded,
} from "../_shared/payments.ts";
import { newDeliveryPush, sendPush } from "../_shared/push.ts";

const ORDER_FIELDS = "id, status, total_cents, currency, stripe_payment_intent_id";

Deno.serve(async (req) => {
  if (req.method !== "POST") return fail(405, "method_not_allowed", "Use POST.");

  const signature = req.headers.get("stripe-signature");
  if (!signature) return fail(400, "no_signature", "Missing signature.");

  let event: Stripe.Event;
  try {
    const raw = await req.text();
    event = await stripe.webhooks.constructEventAsync(raw, signature, stripeWebhookSecret(), undefined, stripeCrypto);
  } catch {
    return fail(400, "bad_signature", "Invalid signature.");
  }

  // Record first. A previously processed event is acknowledged and skipped.
  const { data: seen } = await admin
    .from("payment_events")
    .select("processed_at")
    .eq("stripe_event_id", event.id)
    .maybeSingle();
  if (seen?.processed_at) return json({ received: true, duplicate: true });
  if (!seen) {
    await admin.from("payment_events").insert({ stripe_event_id: event.id, type: event.type });
  }

  try {
    const outcome = await handle(event);
    await admin
      .from("payment_events")
      .update({ processed_at: new Date().toISOString(), outcome: outcome.result, order_id: outcome.orderId })
      .eq("stripe_event_id", event.id);
    return json({ received: true, outcome: outcome.result });
  } catch (e) {
    console.error("webhook handler failed", event.type, event.id, e);
    return fail(500, "retry", "Processing failed; Stripe will retry."); // not marked processed
  }
});

async function loadOrderByIntent(intent: Stripe.PaymentIntent): Promise<OrderSnapshot | null> {
  const orderId = intent.metadata?.order_id;
  if (!orderId) return null;
  const { data } = await admin.from("orders").select(ORDER_FIELDS).eq("id", orderId).maybeSingle();
  return (data as OrderSnapshot | null) ?? null;
}

async function handle(event: Stripe.Event): Promise<{ result: string; orderId?: string }> {
  switch (event.type) {
    case "payment_intent.succeeded": {
      const intent = event.data.object as Stripe.PaymentIntent;
      const order = await loadOrderByIntent(intent);
      const decision = decidePaymentSucceeded(order, intent);

      if (decision === "confirm" && order) {
        const { data, error } = await admin.rpc("confirm_order_payment", { p_order: order.id });
        if (error) throw error;
        const result = data as { confirmed: boolean; delivery_id?: string; driver_push_token?: string | null };
        if (result.confirmed && result.delivery_id) {
          await sendPush(newDeliveryPush(result.driver_push_token, result.delivery_id));
        }
        return { result: result.confirmed ? "confirmed" : "duplicate", orderId: order.id };
      }

      if (decision === "refund" && order) {
        // Customer cancelled while the card was being charged: give the money back.
        const refund = await stripe.refunds.create(
          { payment_intent: intent.id, metadata: { order_id: order.id, reason: "cancelled_before_confirmation" } },
          { idempotencyKey: idempotencyKeys.refund(order.id) },
        );
        await admin
          .from("orders")
          .update({ status: "refund_pending", stripe_refund_id: refund.id })
          .eq("id", order.id)
          .eq("status", "cancelled");
        return { result: "refunded_cancelled_order", orderId: order.id };
      }

      if (decision === "review" && order) {
        await admin
          .from("orders")
          .update({ status: "payment_review", last_error: "payment did not match the order" })
          .eq("id", order.id)
          .eq("status", "pending_payment");
        return { result: "review", orderId: order.id };
      }

      return { result: decision, orderId: order?.id };
    }

    case "payment_intent.payment_failed": {
      const intent = event.data.object as Stripe.PaymentIntent;
      const order = await loadOrderByIntent(intent);
      if (!order) return { result: "unknown_order" };
      await admin
        .from("orders")
        .update({ last_error: intent.last_payment_error?.message?.slice(0, 200) ?? "payment failed" })
        .eq("id", order.id)
        .eq("status", "pending_payment");
      return { result: "payment_failed", orderId: order.id };
    }

    case "payment_intent.canceled": {
      const intent = event.data.object as Stripe.PaymentIntent;
      const order = await loadOrderByIntent(intent);
      if (!order) return { result: "unknown_order" };
      await admin
        .from("orders")
        .update({ status: "cancelled", cancelled_at: new Date().toISOString() })
        .eq("id", order.id)
        .eq("status", "pending_payment");
      return { result: "intent_cancelled", orderId: order.id };
    }

    case "charge.refunded": {
      const charge = event.data.object as Stripe.Charge;
      const intentId = typeof charge.payment_intent === "string" ? charge.payment_intent : charge.payment_intent?.id;
      if (!intentId) return { result: "no_intent" };
      const { data } = await admin.from("orders").select(ORDER_FIELDS).eq("stripe_payment_intent_id", intentId).maybeSingle();
      const order = (data as OrderSnapshot | null) ?? null;
      if (!shouldMarkRefunded(order, charge.amount_refunded)) return { result: "ignored", orderId: order?.id };
      await admin
        .from("orders")
        .update({ status: "refunded", refunded_at: new Date().toISOString(), last_error: null })
        .eq("id", order!.id)
        .in("status", ["refund_pending", "cancelled"]);
      return { result: "refunded", orderId: order!.id };
    }

    default:
      return { result: "ignored" };
  }
}
