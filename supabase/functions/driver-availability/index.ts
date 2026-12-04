// POST /driver-availability   Body: { available: boolean }
// Going online assigns waiting paid deliveries and pushes each one.

import { admin, requireCaller } from "../_shared/clients.ts";
import { HttpError, json, readJson, serve } from "../_shared/http.ts";
import { newDeliveryPush, sendPush } from "../_shared/push.ts";

serve(async (req) => {
  const caller = await requireCaller(req, "driver");
  const { available } = await readJson(req);
  if (typeof available !== "boolean") throw new HttpError(400, "bad_request", "available must be true or false.");

  const { data, error } = await admin.rpc("set_driver_availability", { p_driver: caller.id, p_available: available });
  if (error) throw error;
  const assigned = (data ?? []) as string[];

  if (assigned.length) {
    const { data: me } = await admin.from("profiles").select("expo_push_token").eq("id", caller.id).single();
    await sendPush(assigned.flatMap((id) => newDeliveryPush(me?.expo_push_token, id)));
  }
  return json({ available, assigned });
});
