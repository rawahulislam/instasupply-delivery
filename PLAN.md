# Plan: InstaSupply order-and-delivery app

One Expo (React Native, TypeScript) app with two roles, Customer and Driver. Backend is Supabase (Auth, Postgres with RLS, Realtime, Edge Functions). Payments are Stripe test mode via PaymentSheet. Built with a dev client, not Expo Go, because of Stripe, background location and the native module.

## 1. Database tables and who can read or write them

All tables have RLS on. Every policy also requires a `second_factor` claim in the JWT, so a stolen password alone (no phone code) reads nothing. Clients never write money or status columns directly: those go through Edge Functions (service role) or `security definer` RPCs that check the caller.

| Table | Purpose | Read | Write |
|---|---|---|---|
| `profiles` | id = auth user, `role` (customer/driver), name, phone, `push_token` (FCM device token), `is_available` (drivers) | Own row | Own row: name, push token, availability only. A trigger blocks changes to `role` |
| `products` | Short catalogue, `price_cents`, `currency`, `active` | Any signed-in user | Nobody from the app (migrations/seed only) |
| `orders` | `customer_id`, `status`, `total_cents`, `currency`, `stripe_payment_intent_id` (unique), drop-off address and lat/lng, timestamps | The customer who owns it; the driver assigned to its delivery | Edge Functions only |
| `order_items` | `order_id`, `product_id`, `quantity`, `unit_price_cents` (price snapshot) | Same as its order | Edge Functions only |
| `deliveries` | `order_id` (unique), `driver_id`, `status` (assigned, picked_up, delivered, cancelled), timestamps | Assigned driver; the order's customer | Driver via RPC `advance_delivery()`, which enforces assigned → picked_up → delivered and checks `driver_id = auth.uid()`; functions for create/cancel |
| `delivery_locations` | Latest driver position per active delivery (`delivery_id` PK, lat, lng, heading, `updated_at`) | The order's customer and the driver | Driver via RPC `report_location()`, only while the delivery is assigned or picked_up |
| `delivery_route_points` | Fixes from the picked-up leg (lat, lng, recorded_at), kept after delivery to draw the driven route. Added during the build | The order's customer and the driver, also after delivery | `report_location()` only, max 5000 per delivery |
| `payment_events` | Stripe event id (PK), type, received_at | Nobody | Webhook function only (idempotency log) |

Realtime: customers subscribe to their `orders`/`deliveries`/`delivery_locations` rows; drivers to their `deliveries`. Realtime respects RLS, so nobody receives another user's rows.

Roles: customers sign themselves up. Drivers are created by a seed/admin script with the service role. Sign-up metadata is ignored for `role`, so a user cannot make themselves a driver.

## 2. How the money moves

1. Customer builds a cart and taps Pay. The app calls `create-order` with product ids, quantities and an idempotency key generated once per checkout.
2. `create-order` validates input, loads prices from `products` (client prices are never trusted), computes the total, inserts the order as `pending_payment`, creates a Stripe PaymentIntent (CAD, `metadata.order_id`, Stripe idempotency key = the checkout key) and returns the client secret.
3. The app shows PaymentSheet. A successful sheet only moves the screen to "Confirming payment". The order is NOT confirmed by the app.
4. Stripe calls `stripe-webhook`. The function verifies the signature on the raw body, records the event id (duplicates are ignored), checks amount and currency match the order, then runs a conditional update `pending_payment → paid`. Only that update creates the delivery, assigns a driver and sends the push.
5. Cancel (`cancel-order`, owner only):
   - `pending_payment`: cancel the PaymentIntent, order `cancelled`.
   - `paid` and not yet picked up: refund through Stripe (idempotency key per order), order `refund_pending`, delivery `cancelled`, driver notified. `charge.refunded` webhook moves the order to `refunded`.
   - Picked up or delivered: cannot be cancelled in the app.

### What can go wrong, and the answer

- Webhook arrives twice or out of order: event-id table plus conditional status updates make every handler idempotent.
- App is killed after paying: the webhook still confirms; the app reloads state from the database.
- Client edits prices or quantities: totals are computed server-side; quantities are bounded (1 to 20) and products must be active.
- Double tap on Pay: same idempotency key gives the same order and PaymentIntent.
- Payment fails or needs 3-D Secure: order stays `pending_payment`; the customer can retry or cancel. Stale pending orders are cancelled after 30 minutes.
- Customer cancels while the payment is succeeding: if `payment_intent.succeeded` lands on a cancelled order, the webhook refunds automatically.
- Amount mismatch: order marked `payment_review`, never `paid`.
- Refund call fails: order stays `refund_pending` with the error stored; it is retried on the next cancel call or webhook.
- No driver available: delivery is created unassigned and assigned when a driver turns availability on.
- Secrets: Stripe secret and webhook secret live only in Edge Function secrets; `.env.example` holds placeholders.

## 3. Other pieces

- Sign in: email and password, then phone OTP. (Change after planning: Supabase phone MFA is a paid add-on, so it is built from free features.) The password session opens a 10-minute challenge, then the user signs in with a phone OTP; a custom access token hook sets `second_factor = true` only for an OTP session that consumed an open challenge. Password alone or phone code alone gets no data. Session is stored in SecureStore.
- Assignment: available driver with the fewest active deliveries, oldest `updated_at` first.
- Push: Expo Notifications (FCM on Android). Sent from the webhook through the Expo Push API with `data.deliveryId`. Tapping opens `/driver/delivery/[id]`, including from a killed app (last notification response is read on start).
- Tracking: driver app runs `expo-location` background updates with `expo-task-manager` (Android foreground service, iOS background location mode), throttled to 10 m or 5 s. The customer's map subscribes to `delivery_locations`. Maps: MapLibre with free OpenFreeMap tiles (changed from Google Maps during the build: Google requires a billing account even for free-tier map loads).
- Native module: local Expo module `battery-status` written in Swift (UIDevice, ProcessInfo) and Kotlin (BatteryManager, PowerManager). No third-party battery library. The driver gets a warning before starting a delivery if battery is under 20 percent or low-power mode is on.
- Tests: payment rules (totals, cancel rules, webhook transitions, amount checks) live in pure TypeScript shared by the functions and are covered by Vitest.

## 4. Assumptions where the brief is not clear

1. Currency is CAD (InstaSupply is in Toronto). No tax, tip or delivery fee.
2. "Phone code after email and password" means a second factor on every sign-in, not only at sign-up.
3. Drivers are provisioned by the business, not self-registered.
4. One order equals one delivery from a single store location; the drop-off is the customer's typed address plus a pin.
5. "Confirmed" means the webhook saw `payment_intent.succeeded`. Card authorisation with immediate capture.
6. Cancellation is allowed until the driver marks the order picked up; after that it is a support issue.
7. The customer sees the driver's location only while their own delivery is active.
8. Push must work on a real Android phone; iOS push is best effort (needs a paid Apple account).
9. Expo Modules API is the bridge for the native module (it is the platform's own module system); the battery logic itself is hand-written.
10. Test phone numbers with fixed OTP codes are configured in Supabase Auth for the four test users.
