import { PaymentRuleError } from "./payments.ts";

export class HttpError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

const headers = { "content-type": "application/json", "cache-control": "no-store" };

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers });
}

export function fail(status: number, code: string, message: string): Response {
  return json({ error: { code, message } }, status);
}

/** Reads a small JSON body. Anything larger than the limit is rejected. */
export async function readJson(req: Request, maxBytes = 16_384): Promise<Record<string, unknown>> {
  const text = await req.text();
  if (text.length > maxBytes) throw new HttpError(413, "too_large", "Request body is too large.");
  try {
    const parsed = JSON.parse(text);
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error();
    return parsed as Record<string, unknown>;
  } catch {
    throw new HttpError(400, "bad_json", "Request body must be a JSON object.");
  }
}

/** POST-only handler with uniform error responses. Internal errors are never leaked. */
export function serve(handler: (req: Request) => Promise<Response>) {
  Deno.serve(async (req) => {
    if (req.method !== "POST") return fail(405, "method_not_allowed", "Use POST.");
    try {
      return await handler(req);
    } catch (e) {
      if (e instanceof HttpError) return fail(e.status, e.code, e.message);
      if (e instanceof PaymentRuleError) return fail(400, e.code, e.message);
      console.error(e);
      return fail(500, "internal", "Something went wrong. Please try again.");
    }
  });
}
