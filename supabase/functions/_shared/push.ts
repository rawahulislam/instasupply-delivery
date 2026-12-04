// Android push straight through Firebase Cloud Messaging (HTTP v1).
//
// Messages are data-only and high priority, so expo-notifications in the app
// builds and shows the notification itself whether the app is open, in the
// background or closed, and hands `body` (JSON) back as notification data on tap.
//
// Secret FCM_SERVICE_ACCOUNT_B64: base64 of the Firebase service-account JSON.

export interface PushMessage {
  to: string;
  title: string;
  body: string;
  data: Record<string, string>;
}

interface ServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}

let account: ServiceAccount | null | undefined;
let cachedToken: { value: string; expiresAt: number } | null = null;

function serviceAccount(): ServiceAccount | null {
  if (account !== undefined) return account;
  const b64 = Deno.env.get("FCM_SERVICE_ACCOUNT_B64");
  account = b64 ? (JSON.parse(atob(b64)) as ServiceAccount) : null;
  if (!account) console.warn("FCM_SERVICE_ACCOUNT_B64 not set; push disabled");
  return account;
}

const b64url = (bytes: Uint8Array | string) =>
  btoa(typeof bytes === "string" ? bytes : String.fromCharCode(...bytes))
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

async function accessToken(sa: ServiceAccount): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  if (cachedToken && cachedToken.expiresAt - 60 > now) return cachedToken.value;

  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(JSON.stringify({
    iss: sa.client_email,
    scope: "https://www.googleapis.com/auth/firebase.messaging",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  }));
  const pem = sa.private_key.replace(/-----[A-Z ]+-----/g, "").replace(/\s+/g, "");
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey(
    "pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"],
  );
  const signature = new Uint8Array(
    await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(`${header}.${claims}`)),
  );

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${header}.${claims}.${b64url(signature)}`,
    }),
  });
  if (!res.ok) throw new Error(`google token ${res.status}: ${await res.text()}`);
  const json = await res.json() as { access_token: string; expires_in: number };
  cachedToken = { value: json.access_token, expiresAt: now + json.expires_in };
  return json.access_token;
}

export async function sendPush(messages: PushMessage[]): Promise<void> {
  const sa = serviceAccount();
  const valid = messages.filter((m) => /^[A-Za-z0-9_:-]{32,}$/.test(m.to));
  if (!sa || valid.length === 0) return;
  try {
    const token = await accessToken(sa);
    await Promise.all(valid.map(async (m) => {
      const res = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
        body: JSON.stringify({
          message: {
            token: m.to,
            android: { priority: "HIGH", ttl: "3600s" },
            data: {
              channelId: "deliveries",
              title: m.title,
              message: m.body,
              body: JSON.stringify(m.data),
            },
          },
        }),
      });
      if (!res.ok) console.error("push failed", res.status, await res.text());
    }));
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
