// POST /cancel-order   Body: { orderId }
// Before payment: cancel the PaymentIntent. Paid but not picked up: refund.
// Picked up or delivered: refused. Only the order's own customer may cancel.

import { admin, requireCaller, stripe } from "../_shared/clients.ts";
import { HttpError, json, readJson, serve } from "../_shared/http.ts";
import { decideCancel, type DeliveryStatus, idempotencyKeys, isUuid, type OrderStatus } from "../_shared/payments.ts";
import { sendPush } from "../_shared/push.ts";

const REASONS: Record<string, string> = {
  already_cancelled: "This order is already cancelled.",
  already_picked_up: "The driver has already picked up this order.",
  delivered: "This order has been delivered.",
  under_review: "This payment is being reviewed. Please contact support.",
};

serve(async (req) => {
  const caller = await requireCaller(req, "customer");
  const { orderId } = await readJson(req);
  if (!isUuid(orderId)) throw new HttpError(400, "bad_request", "Unknown order.");

  const { data: order } = await admin
    .from("orders")
    .select("id, customer_id, status, stripe_payment_intent_id, deliveries(status)")
    .eq("id", orderId)
    .maybeSingle();
  // Someone else's order looks exactly like a missing one.
  if (!order || order.customer_id !== caller.id) throw new HttpError(404, "not_found", "Order not found.");

  const delivery = (Array.isArray(order.deliveries) ? order.deliveries[0] : order.deliveries) as
    | { status: DeliveryStatus }
    | null
    | undefined;
  const decision = decideCancel(order.status as OrderStatus, delivery?.status ?? null);

  if (decision.action === "none") {
    throw new HttpError(409, decision.reason, REASONS[decision.reason]);
  }

  if (decision.action === "cancel_intent") {
    const { data: updated } = await admin
      .from("orders")
      .update({ status: "cancelled", cancelled_at: new Date().toISOString() })
      .eq("id", order.id)
      .eq("status", "pending_payment")
      .select("id");
    if (!updated?.length) throw new HttpError(409, "changed", "The order just changed. Pull to refresh and try again.");

    if (order.stripe_payment_intent_id) {
      try {
        await stripe.paymentIntents.cancel(order.stripe_payment_intent_id, undefined, {
          idempotencyKey: idempotencyKeys.cancelIntent(order.id),
        });
      } catch (e) {
        // Usually means the payment succeeded at the same moment. The webhook
        // sees a cancelled order and refunds it automatically.
        console.warn("intent cancel failed; webhook will refund if charged", order.id, e);
      }
    }
    return json({ status: "cancelled" });
  }

  // refund or retry_refund
  const { data: begin, error } = await admin.rpc("begin_refund", { p_order: order.id });
  if (error) throw error;
  const result = begin as { ok: boolean; reason?: string; retry?: boolean; driver_push_token?: string | null; delivery_id?: string };
  if (!result.ok) {
    const reason = result.reason ?? "changed";
    throw new HttpError(409, reason, REASONS[reason] ?? "The order just changed. Pull to refresh and try again.");
  }

  if (!result.retry && result.driver_push_token && result.delivery_id) {
    await sendPush([{
      to: result.driver_push_token,
      title: "Delivery cancelled",
      body: "The customer cancelled this order. Do not pick it up.",
      data: { type: "delivery_cancelled", deliveryId: result.delivery_id, url: `instasupply://driver/delivery/${result.delivery_id}` },
    }]);
  }

  try {
    const refund = await stripe.refunds.create(
      { payment_intent: order.stripe_payment_intent_id!, metadata: { order_id: order.id, reason: "customer_cancelled" } },
      { idempotencyKey: idempotencyKeys.refund(order.id) },
    );
    await admin.from("orders").update({ stripe_refund_id: refund.id, last_error: null }).eq("id", order.id);
    return json({ status: "refund_pending" });
  } catch (e) {
    console.error("refund failed", order.id, e);
    await admin.from("orders").update({ last_error: "refund failed, will retry" }).eq("id", order.id);
    throw new HttpError(502, "refund_failed", "Your order is cancelled. The refund did not go through yet; tap Cancel again to retry.");
  }
});
