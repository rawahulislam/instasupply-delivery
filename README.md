# InstaSupply Delivery

One React Native app with two roles, in InstaSupply's brand. Customers order building supplies to a jobsite, pay with Stripe (test mode), and watch the driver on a free OpenStreetMap map along the real road route. Drivers get a push for each new delivery, mark it picked up and then delivered, and share their location while the app is in the background. A Swift and Kotlin module reads the battery level and power-saving mode, and warns the driver before a pickup.

The plan (tables, who can read and write each one, how money moves, assumptions) is in [PLAN.md](PLAN.md). It was committed before any code.

**Beyond the brief**
- Search, category filters and **Buy again** (refills the cart from the last delivered order).
- **Delivery instructions** at checkout (gate code, where to drop), shown to the driver. Validated and capped at 280 characters on the server.
- **Road routes** (OSRM on OpenStreetMap) with drive time, and the **driven route** is kept after delivery for the customer and driver to review.
- InstaSupply logo, colours and Plus Jakarta Sans; app icon, splash screen and a short animated intro; the notification icon is the InstaSupply mark.
- `npm run test:attack`: a black-box attack test against the live backend (see Security).

## Stack

| Layer | Choice |
| --- | --- |
| App | Expo SDK 58 (React Native 0.88, React 19), Expo Router, development build (not Expo Go) |
| Backend | Supabase: Postgres with RLS, Auth, Realtime, Edge Functions (Deno), pg_cron |
| Payments | Stripe PaymentIntents and PaymentSheet, test mode. The webhook is the only thing that marks an order paid. |
| Maps | MapLibre (`@maplibre/maplibre-react-native`) with free OpenFreeMap vector tiles (OpenStreetMap data), dark style. No API key or billing. |
| Push | Firebase Cloud Messaging HTTP v1, sent straight from the Edge Functions (Android) |
| Native | `modules/battery-status`: Expo Modules API, Swift (`UIDevice`, `ProcessInfo`) and Kotlin (`BatteryManager`, `PowerManager`) |
| UI | Custom dark theme and Lucide icons. No emojis. |

## Repository layout

```
PLAN.md                          the plan
src/app/(auth)/                  sign in, sign up, phone link, phone code
src/app/customer/                shop, checkout, orders, live order tracking
src/app/driver/                  deliveries, delivery detail, account
src/lib/                         Supabase client, auth flow, push, background tracking
modules/battery-status/          our own Swift + Kotlin module (and its rule + tests)
supabase/migrations/             schema, RLS, second-factor hook, delivery workflow, cron
supabase/functions/              create-order, stripe-webhook, cancel-order, driver-availability
supabase/functions/_shared/      payment rules (pure, unit tested), Stripe/Supabase clients, push
supabase/tests/security_test.sql database security and state-machine tests
scripts/seed-users.mjs           creates the 2 test customers and 2 test drivers
```

## Tests

```bash
npm test            # Vitest: payment rules (pricing, webhook decisions, cancel/refund) + battery rule
npm run test:db     # every migration on a throwaway local Postgres, then the security tests
npm run test:e2e    # end-to-end against a deployed project (Stripe test mode), see below
npm run test:attack # tries to break into the deployed project with the public key + test logins
npm run typecheck
npm run lint
```

`npm run test:db` needs `postgres` and `psql` on your PATH (`brew install postgresql@16`). No Docker is needed. It loads a small stand-in for Supabase's `auth` schema and roles (`supabase/tests/supabase_stub.sql`). It then switches between the `anon`, `authenticated`, `service_role` and `supabase_auth_admin` roles and checks the following:

- Signed-out users can't read anything.
- A session with only the password, or only a phone code, sees no rows.
- Customers see only their own orders.
- Drivers see only deliveries assigned to them.
- Nobody can write to orders or deliveries directly, or change their own role.
- A duplicate webhook does nothing.
- A cancelled order is never confirmed.
- A refund can't start after pickup.
- Late location fixes are ignored.
- The customer sees the driver's location only during an active delivery.

`npm run test:e2e` runs against the deployed project. It signs in the four seeded users through the real password-then-phone-code flow and places an order through `create-order`. It pays the order the way PaymentSheet does, by confirming the PaymentIntent with Stripe's test card, then waits for **Stripe's webhook** to mark it paid. It then walks the driver through pickup, location and delivery. It also checks a cancel-and-refund and an unpaid cancel, and that the other customer and driver can't see any of it. It needs a test-mode `STRIPE_SECRET_KEY` in `supabase/.env`, and refuses to run with a live key.

## Setup

You need Node 20+, a Mac with Xcode (for iOS) and Android Studio (for Android), plus free accounts with Supabase, Stripe, Google Cloud, Firebase and Expo.

```bash
npm install
cp .env.example .env            # fill in as you go
```

### 1. Supabase

```bash
npx supabase login
npx supabase link --project-ref <your-project-ref>
npx supabase db push --include-seed       # migrations + product catalogue
```

Then make these changes in the dashboard. `supabase/config.jsonc` holds the same settings for a local stack.

1. **Authentication > Sign In / Providers > Phone**:
   - Enable it and turn on phone confirmations.
   - Pick Twilio and enter any placeholder values. Test numbers never send an SMS.
   - Add these test numbers: `14165550101=101101, 14165550102=102102, 14165550201=201201, 14165550202=202202`.
2. **Authentication > Sign In / Providers > Email**: set a minimum password length of 10, requiring letters and digits.
3. **Authentication > Hooks > Customize Access Token (JWT) Claims**: choose Postgres, then `public.custom_access_token_hook`. Without this hook nobody gets the `second_factor` claim, so every screen stays empty.
4. **Project Settings > API**: copy the URL and the anon or publishable key into `.env`, and the service role key into `SUPABASE_SERVICE_ROLE_KEY`. The service role key is used only by the seed script.

Create the four test users:

```bash
npm run seed:users
```

### 2. Stripe (test mode)

1. Put your publishable key (`pk_test_...`) into `.env`.
2. Create `supabase/.env`, which git ignores. Put `STRIPE_SECRET_KEY=sk_test_...` in it.
3. Add a webhook endpoint at `https://<project-ref>.supabase.co/functions/v1/stripe-webhook`. Subscribe it to these events:
   - `payment_intent.succeeded`
   - `payment_intent.payment_failed`
   - `payment_intent.canceled`
   - `charge.refunded`
4. Copy the endpoint's signing secret into `supabase/.env` as `STRIPE_WEBHOOK_SECRET`.

Deploy the functions:

```bash
npx supabase secrets set --env-file supabase/.env
npx supabase functions deploy --use-api      # no Docker needed
```

Every function checks its own caller. The user functions use `auth.getClaims()` and also require the `second_factor` claim and the right role from the database. The webhook checks Stripe's signature. That's why `verify_jwt` is off in `config.jsonc`, which also keeps the functions working with the new asymmetric JWT signing keys.

### 3. Maps

Nothing to set up. The maps use MapLibre with [OpenFreeMap](https://openfreemap.org) tiles, which are free and need no key. The OpenStreetMap attribution shows on every map. Checkout uses a fixed centre pin: the customer moves the map until the pin is on their door.

### 4. Push notifications (Android)

The Edge Functions send through Firebase Cloud Messaging directly. They sign a short-lived Google token with a service account. This needs no Expo account.

1. Create a Firebase project and add an Android app with package `ca.instasupply.delivery`. Download `google-services.json` to the repository root. Git ignores it.
2. In Google Cloud IAM, create a service account with only the **Firebase Cloud Messaging API Admin** role, and create a JSON key for it.
3. Base64 the key into `supabase/.env` as `FCM_SERVICE_ACCOUNT_B64`, then run `npx supabase secrets set --env-file supabase/.env`.

Messages are data-only and high priority. `expo-notifications` builds the notification itself in every app state, and a tap opens the delivery.

### 5. Run and build

Native code (maps, Stripe, background location, our battery module) means you need a development build:

```bash
npx expo run:android        # or: npx expo run:ios     (local builds)
npx expo start              # then open the dev build
```

**Development server URL.** When the development build opens, it asks for a development server URL. That's Metro, the JavaScript server started by `npx expo start`, on port 8081:

| Where the app runs | URL to enter |
| --- | --- |
| iOS simulator | `http://localhost:8081` |
| Android emulator | `http://10.0.2.2:8081` (the emulator's address for your computer) |
| Phone on the same Wi-Fi | `http://<your computer's LAN IP>:8081`, for example `http://192.168.1.20:8081`. On a Mac: `ipconfig getifaddr en0` |
| Android phone over USB | run `adb reverse tcp:8081 tcp:8081`, then use `http://localhost:8081` |

`npx expo start` also prints this URL and a QR code. Scanning the QR code with the phone's camera opens the development build directly. If a phone on Wi-Fi can't connect, the network is probably blocking devices from reaching each other (common on office and guest Wi-Fi). Use USB, or `npx expo start --tunnel`. The macOS firewall may also ask to allow incoming connections for `node`.

The release APK below doesn't need a development server: the JavaScript is bundled inside it.

To build the APK locally (no EAS account needed):

```bash
npx expo prebuild --platform android
cd android && ./gradlew assembleRelease -x lintVitalAnalyzeRelease -x lintVitalReportRelease -x lintVitalRelease
# -> android/app/build/outputs/apk/release/app-release.apk
```

The APK (about 140 MB) contains all four CPU architectures, so it installs on phones and emulators alike. It's signed with the debug key, which is fine for sideloading but not for a store. Release lint is skipped because it tries to resolve Stripe's card push-provisioning add-on, whose Google dependency isn't published. The app doesn't use it, and `app.config.ts` adds the matching R8 rule.

## Test logins

All four accounts share one password, which is sent with the submission. It is not in this repository. Sign in with email and password, then enter the phone code.

| Role | Email | Phone | Code |
| --- | --- | --- | --- |
| Customer | customer1@instasupply.test | +1 416 555 0101 | 101101 |
| Customer | customer2@instasupply.test | +1 416 555 0102 | 102102 |
| Driver | driver1@instasupply.test | +1 416 555 0201 | 201201 |
| Driver | driver2@instasupply.test | +1 416 555 0202 | 202202 |

New customers can sign up in the app. Their phone code needs a real SMS provider, or one of the test numbers above. Drivers can't sign up: only the seed script, using the service role, can make an account a driver.

Stripe test card: `4242 4242 4242 4242`, any future expiry date, any CVC. For a 3-D Secure challenge use `4000 0027 6000 3184`. For a declined card use `4000 0000 0000 0002`.

## How to trigger a test delivery

1. **Driver phone.** Sign in as `driver1`. Allow notifications and location, choosing "Allow all the time" on Android or "Always" on iOS. Turn **You are online** on.
2. **Customer phone or simulator.** Sign in as `customer1`, add a few products and tap **Checkout**. Drag the pin or tap **Use my location**, then pay with `4242 4242 4242 4242`.
3. The order shows **Confirming payment** until Stripe calls the webhook. The webhook then:
   - marks the order paid;
   - creates the delivery and assigns the online driver with the fewest active deliveries;
   - sends a push to that driver.
4. **Driver.** Tap the notification. This works with the app open, in the background, or closed. It opens that delivery.
5. Tap **Confirm pickup**. If the battery is under 20% and not charging, or power saving is on, the app warns you first. Location sharing starts as a foreground service. You can lock the phone or switch apps.
6. **Customer.** Open the order. The truck moves along the road route on the map, with an ETA from the route. After delivery the order shows the route the driver actually drove.
7. **Driver.** Tap **Mark delivered**. Location sharing stops, the location row is deleted, and the order completes.

Some other paths to try:

- Cancel before pickup: you get a full refund, and the driver's screen shows the delivery as cancelled.
- Cancel before payment: the PaymentIntent is cancelled.
- Pay while no driver is online: the delivery waits, and the first driver to go online gets it and a push.

To move the driver without driving, use simulated locations. On Android: Emulator > Extended controls > Location > Routes. On iOS: Simulator > Features > Location > City Run.

## Security in short

The full access table is in PLAN.md.

**Who can read what**
- The app can only **read**, and RLS limits each user to their own rows.
- Every policy also requires the `second_factor` claim. The access-token hook sets it only when a phone-code sign-in follows a password sign-in within 10 minutes.

**Who can write**
- Writes go through Edge Functions using the service role, or through two driver RPCs: `advance_delivery` and `report_location`.
- These RPCs check the caller and only allow legal status changes.
- The only column a user can change directly is their own name and push token on their profile.

**Payments**
- Prices are computed on the server from the database.
- The amount and currency in the webhook are checked against the order. A mismatch puts the order into review.
- Each Stripe event is processed once, using the event ID.
- Every Stripe call that creates something carries an idempotency key.
- Unpaid orders expire after 30 minutes. If one is charged later, it is refunded automatically.

**Abuse limits**
- Orders: 10 per 10 minutes per customer.
- Phone challenges: 5 per 15 minutes.
- Request bodies: 16 KB.
- Order size: 20 lines × 20 units, and $10,000.

**Secrets**
- No secret is in the app or this repository. `.env.example` has placeholders only.
- The Stripe webhook signing secret was rotated after it appeared in the AI chat that is part of this submission.

**Attack test** (`npm run test:attack`, about 70 checks, run against the live project; every check passes only when the attack fails)
- Public key only: no table, RPC, private schema, GraphQL type or storage bucket is reachable; Edge Functions answer 401.
- Forged JWTs (wrong signature, `alg: none`, `role: service_role`, `second_factor: true`) are rejected.
- Password without the phone code, or the published phone code without the password, gets no data and can't order.
- Customer against customer and driver against driver: no reading, cancelling, updating or spoofing on someone else's order, delivery, route or profile. No self-promotion to driver.
- SQL injection in filters, LIKE patterns, RPC arguments and order fields: values are bound parameters and stored as text.
- Money: client-sent prices, totals, status and owner are ignored; bad quantities, unknown products, empty or huge carts, bad coordinates, malformed or oversized bodies are rejected.
- Forged Stripe webhooks (no signature, wrong signature) are rejected.

Supabase's security advisor reports no errors. Its warnings are by design: three `SECURITY DEFINER` RPCs that check the caller themselves, and `payment_events` having RLS with no policies (only the service role uses it). Leaked-password protection needs a paid plan.

## What's not finished

- **iOS push.** This needs an APNs key, which needs a paid Apple Developer account, so the iOS app doesn't register for push. Android is the push target.
- **Signing out doesn't end access immediately.** Edge Functions check the token's signature and expiry. They don't check whether the session was signed out, so a signed-out access token keeps working until it expires (1 hour by default).
- **Routing uses public OSRM servers.** Road routes and the ETA come from OSRM on OpenStreetMap roads (routing.openstreetmap.de, then router.project-osrm.org), which are free but meant for light use. They are refetched only when the driver moves about 150 m. Production would run its own OSRM or Valhalla. If routing is unavailable, the map falls back to a straight line and a straight-line ETA.
- **Driver assignment** is "fewest active deliveries". It doesn't consider distance. There is no admin screen; drivers are created with the seed script.
- **The end-to-end test needs a deployed project.** `npm run test:e2e` covers the functions and the webhook, but it runs against a real project in Stripe test mode, not in CI.
- **No tax or delivery fee.** Prices are in CAD.
- **Keeping the backend up.** Free Supabase projects pause after 7 days without traffic. `.github/workflows/keep-alive.yml` pings it daily once the repository secrets `SUPABASE_URL` and `SUPABASE_ANON_KEY` are set.
- **Product images.** Products show category icons, not photos.
