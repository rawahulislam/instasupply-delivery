import { createClient } from "@supabase/supabase-js";
import Stripe from "stripe";
import { HttpError } from "./http.ts";

function env(name: string, fallback?: string): string {
  const value = Deno.env.get(name) ?? (fallback ? Deno.env.get(fallback) : undefined);
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

/** Service-role client. Bypasses RLS, so every caller check happens in code first. */
export const admin = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY", "SERVICE_ROLE_KEY"), {
  auth: { persistSession: false, autoRefreshToken: false },
});

export const stripe = new Stripe(env("STRIPE_SECRET_KEY"), {
  httpClient: Stripe.createFetchHttpClient(),
});

export const stripeCrypto = Stripe.createSubtleCryptoProvider();

export function stripeWebhookSecret(): string {
  return env("STRIPE_WEBHOOK_SECRET");
}

export interface Caller {
  id: string;
  fullName: string;
}

/**
 * Verifies the caller's JWT, requires a second-factor session and checks the
 * role against the database (not the token), so a stale claim cannot escalate.
 */
export async function requireCaller(req: Request, role: "customer" | "driver"): Promise<Caller> {
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) throw new HttpError(401, "unauthenticated", "Sign in first.");

  const { data, error } = await admin.auth.getClaims(token);
  const claims = data?.claims as Record<string, unknown> | undefined;
  if (error || !claims?.sub) throw new HttpError(401, "unauthenticated", "Your session has expired.");
  if (claims.second_factor !== true) {
    throw new HttpError(403, "second_factor_required", "Confirm your phone code to continue.");
  }

  const { data: profile } = await admin
    .from("profiles")
    .select("id, role, full_name")
    .eq("id", claims.sub as string)
    .maybeSingle();
  if (!profile || profile.role !== role) throw new HttpError(403, "forbidden", "Not allowed for this account.");
  return { id: profile.id, fullName: profile.full_name };
}
