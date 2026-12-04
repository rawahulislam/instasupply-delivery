// Expo Push API (delivers through FCM on Android and APNs on iOS).
export interface PushMessage {
  to: string;
  title: string;
  body: string;
  data: Record<string, string>;
}

export async function sendPush(messages: PushMessage[]): Promise<void> {
  const valid = messages.filter((m) => /^Expo(nent)?PushToken\[/.test(m.to));
  if (valid.length === 0) return;
  const accessToken = Deno.env.get("EXPO_ACCESS_TOKEN");
  try {
    const res = await fetch("https://exp.host/--/api/v2/push/send", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json",
        ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
      },
      body: JSON.stringify(
        valid.map((m) => ({ ...m, sound: "default", priority: "high", channelId: "deliveries" })),
      ),
    });
    if (!res.ok) console.error("push failed", res.status, await res.text());
  } catch (e) {
    // A failed push must never fail the payment flow; the driver list is realtime anyway.
    console.error("push error", e);
  }
}

export function newDeliveryPush(token: string | null | undefined, deliveryId: string): PushMessage[] {
  if (!token) return [];
  return [{
    to: token,
    title: "New delivery",
    body: "A paid order is ready for pickup. Tap to open it.",
    data: { type: "new_delivery", deliveryId, url: `instasupply://driver/delivery/${deliveryId}` },
  }];
}
