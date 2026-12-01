# Database models

This is the maintained human-readable reference for the application's PostgreSQL model. Read it
before changing database-backed features and update it in the same change as every schema migration.
The executable source of truth remains `supabase/migrations/`; generated application types live in
`lib/supabase/database.types.ts`.

## Conventions

- UUID identifiers are used for user-owned and transactional records. Small catalog tables use
  identity `bigint` identifiers.
- Timestamps are `timestamptz`. Tables with `updated_at` use the `set_updated_at` trigger.
- Optional foreign keys generally use `ON DELETE SET NULL`; owned child records generally use
  `ON DELETE CASCADE`; historical relationships that must remain valid use `ON DELETE RESTRICT`.
- `cars` stores a snapshot of make, model, fuel type, and consumption even when it references a
  catalog entry. This preserves the actual vehicle details and permits manual entries.
- Every public table has RLS enabled; see "Access control" below. Application checks are not a
  substitute for database protection: a new table enables RLS and gets its policies in the same
  migration, and `supabase/tests/rls_policies.sql` gains cases for it.

## Access control

The API roles are `anon` (logged out) and `authenticated`. The service role bypasses RLS and is used
only by server-only code: sign-in links (`app/login`), platform impact totals
(`lib/impact/queries.ts`, aggregates only) and share links (`lib/sharing/queries.ts`, looked up by
token), plus AI usage/event inserts and metadata cleanup (`docs/AI_RATE_LIMITING.md`).
Screenshot draft recovery uses the authenticated `screenshot_draft_status(uuid)` RPC. It derives
the owner from Auth and returns availability and expiry using database time, without exposing
operation metadata, admitting work, or changing allowance.

| Table | Read | Write |
| --- | --- | --- |
| `cities`, `pickup_points`, `car_models` | everyone | migrations only |
| `profiles` | signed in, except contact columns | own row: insert and update, never `verified_at`, `created_at`, `updated_at`; `photo_url` only an upload in the user's own folder |
| `rides` | signed in: all except other users' drafts | driver updates `status` of own rides, following the lifecycle below; insert only via `create_ride_offer()`; publishing needs a phone number |
| `bookings` | the passenger and the ride's driver | passenger requests (`can_request_seat()`) and cancels own while the ride is published or full and has not departed; driver accepts or declines requests before departure |
| `cars` | owner, and cars attached to visible rides | owner inserts |
| `imports` | creator | creator inserts |
| `trip_shares` | the booking's passenger | the booking's passenger creates and deletes |
| `messages`, `ratings` | ride room members / rater and ratee | see their sections |
| `ride_comments`, `reports`, `chat_ai_budgets`, `ride_routing_gate`, `ride_routing_user_usage` | nobody | nobody (definer functions only) |
| `ai_admission_policies`, `ai_admission_features`, `ai_admission_buckets`, `ai_operations` | nobody | nobody (admission RPC; server-only cleanup) |
| `ai_provider_usage`, `ai_request_events`, `ai_policy_versions` | server only | usage/events: server inserts; policy history: migration trigger |

- Contact columns (`phone`, `instagram`, `facebook`, `social_url`) are withheld by column grants
  and read only through `profile_contacts(uuid[])`: a profile's own contacts, passengers with a
  requested or accepted booking on a ride the viewer drives, and the driver and accepted
  co-passengers of a ride the viewer is accepted on. Column grants do not cover new columns, so a
  new public `profiles` column needs a SELECT grant, and a user-writable one INSERT/UPDATE grants.
  Writes to contact columns must be plain UPDATE or INSERT: an upsert's conflict branch re-reads
  the values and is denied.
- Ride status changes made through the API follow the lifecycle enforced by
  `guard_ride_status_change()`: published ↔ full only when availability matches, published/full →
  completed only after departure, published/full → cancelled only before departure, draft →
  published only for a future departure, and draft → cancelled. Completed and cancelled are final.
  Migrations, the service role and SECURITY DEFINER functions are not restricted.
- Publishing a ride (inserting it as published, or draft → published) on behalf of a signed-in user
  requires the driver's profile to have a valid phone number (`require_driver_phone()`). Seat syncing
  between published and full is not a publish.
- Once a profile has a valid phone, API writes may change it but not remove or invalidate it
  (`guard_profile_phone()`), so drivers of published rides stay reachable.
- `photo_url` written through the API must be an upload in the user's own folder:
  `<host>/storage/v1/object/public/profile-photos/<own id>/<name>.(jpg|jpeg|png|webp)`
  (`guard_profile_photo()`). The database cannot pin the host, so the app renders only photos from
  its own storage host (`profilePhotoSrc()` in `lib/profiles/photo.ts`) and a placeholder otherwise.
- Logged-out visitors read no profiles: `/profile/*` requires sign-in, and share links read the
  driver's name and photo with the service role.
- Chat rooms read their accepted members through `ride_room_roster(uuid)`, which returns only
  passenger ids and decision times to room members. Co-passengers never see each other's bookings,
  whose `message` is a private note to the driver.
- Bookings are written through column grants (`ride_id`, `passenger_id`, `seats`, `message` on
  insert; `status`, `decided_at` on update); seat counts follow through triggers. A driver's
  decision must carry a `decided_at` within five minutes of the statement time.
- `anon` holds no INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES or TRIGGER on any public table, and
  no API role has TRUNCATE.
- New tables and sequences start with no `anon`/`authenticated` privileges (default privileges for
  `postgres` in `public`). A migration adding one grants exactly what it needs next to its RLS
  policies, including USAGE on an identity sequence the API inserts into.
- Functions keep PostgreSQL's PUBLIC execute by default (revoking it would also hide extension
  functions from the API), so every new function revokes PUBLIC/`anon`/`authenticated` execute and
  grants only what it needs. `api_privileges.sql` pins the functions the API roles may call and
  fails on any other callable one.
- `profile_contacts(uuid[])` accepts at most 200 ids and raises `22023` beyond that;
  `getContactDetails()` batches lookups of 100 and returns an error instead of partial results.
  Profile-completion and onboarding callers must distinguish read errors from missing rows:
  failed profile/contact reads show a retryable error, never an incomplete-profile redirect or
  an empty edit form. The request guard responds with 503 and retains refreshed session cookies.
- Policy helpers `is_ride_driver(uuid)`, `is_booking_passenger(uuid)`,
  `is_ride_active(uuid, boolean)` and `can_request_seat(uuid, integer)` are SECURITY DEFINER with fixed empty search paths, derive the
  caller from `auth.uid()`, and are executable by `authenticated` only. They keep rides and bookings
  policies from evaluating each other recursively. `can_request_seat` mirrors the app's request
  rules: a published, future ride by another driver with enough seats, and a matching usable gender
  when the ride is `same_as_driver`.

## Storage

### `profile-photos`

Public bucket for profile avatars. Objects are limited to JPEG, PNG, or WebP files of at most 5 MB.
Authenticated users may insert, update, and delete objects only inside a top-level folder matching
their own Auth user UUID (`<auth.uid()>/<filename>`), and may select (list) only that folder.
The bucket is public, so files load by URL without any SELECT policy: photos are shown on ride pages
and on share links opened without signing in. Nobody else can list the bucket, which would reveal
every user's UUID. Onboarding names uploads
`<auth.uid()>/<uuid>.<jpg|png|webp>` from the file's type.

## Enums

| Enum | Values | Used by |
| --- | --- | --- |
| `profile_gender` | `woman`, `man`, `non_binary`, `prefer_not_to_say` | `profiles.gender` |
| `fuel_type` | `petrol`, `diesel`, `hybrid`, `electric`, `lpg`, `other` | `car_models`, `cars` |
| `ride_gender_preference` | `any`, `same_as_driver` | `rides.gender_preference` |
| `ride_status` | `draft`, `published`, `full`, `completed`, `cancelled` | `rides.status` |
| `ride_source` | `native`, `imported` | `rides.source` |
| `booking_status` | `requested`, `accepted`, `declined`, `cancelled` | `bookings.status` |

## Tables

### `profiles`

Application profile for one Supabase Auth user. `id` is both its primary key and a cascading foreign
key to `auth.users.id`. Required identity fields are `full_name`, `photo_url`, and `university`.
The application requires a valid phone (7–15 digits, optional leading +) for profile completion, including existing accounts. `phone` remains nullable in storage for legacy profiles, which are redirected to onboarding. Optional contact/profile fields are `social_url`, `instagram`, `facebook`, `bio`, and `gender`;
`verified_at` records verification. It also has `created_at` and trigger-maintained `updated_at`.
Names must be 2–100 trimmed characters, university names 2–160, and bios at most 500 characters.
`social_url` stores an optional HTTPS profile URL (up to 500 characters), validated on save; credentials and non-HTTPS URLs are rejected. Existing social columns are preserved.
`driver_details` is a non-null JSON object, defaulting to `{"prompts": []}`. It stores optional
`conversation` (`chatty`, `warm_up`, `quiet`), `music` (`playlist`, `shared`, `quiet`),
`pets` (`welcome`, `ask`, `no_pets`), and `smoking` (`no_smoking`, `stops`) descriptors, plus
up to three unique driving prompts. Each prompt has a catalog `id` (`superpower`, `playlist`,
`snack`, `detour`, `passenger`, `unpopular_opinion`) and a nonblank answer of at most 180 trimmed
characters. `valid_driver_details(jsonb)` enforces shape, catalog values, uniqueness and limits
in a CHECK constraint; the application also validates and trims with Zod. Empty preferences stay
absent, and removing prompts saves an empty array. These details are public and contain no contact
fields. They describe personal preferences, not a replacement for each ride's rules.
Public profiles display the actual `created_at` month as `MM.YYYY`. Their completed-rides total
combines completed drives with accepted passenger bookings on completed rides, excluding their own
drives from the passenger count. If either count fails, the total is unavailable rather than partial.
The Tier 1 demo seed creates 25 clearly synthetic, verified student profiles with deterministic IDs.

### `cities`

Canonical city catalog used by routes. It stores unique Macedonian and English names, searchable
`aliases`, latitude, longitude, and `created_at`. Coordinates are constrained to valid geographic
ranges. Deleting a city cascades to its pickup points, but referenced ride cities prevent deletion.
The catalog is initially seeded with Skopje, Kumanovo, Bitola, Prilep, Tetovo, Shtip, Veles, Ohrid,
Strumica, and Gostivar. `20260923120000_seed_remaining_macedonian_cities.sql` completes it with the
other 24 official towns, so all 34 are routable. Their Latin names drop diacritics (Delcevo, Kicevo,
Radovis) with the diacritic spellings kept as aliases. `scripts/rollback-remaining-macedonian-cities.sql`
reverses that seed by hand, skipping any city a ride already references.

### `pickup_points`

Canonical pickup/drop-off landmarks within a `city_id`, with Macedonian and English names,
`aliases`, coordinates, and `created_at`. Each localized name is unique within a city. The composite
key `(id, city_id)` lets rides enforce that a selected pickup point belongs to the selected city.
The initial seed contains Skopje landmarks only: Mavrovka, Skopje City Mall, Porta Vlae,
Avtokomanda, Ramstore Mall, Transport Centre, and East Gate Mall.
Transport Centre aliases also cover the reusable “главна станица” / “main station” phrasing
verified during location-resolver tuning.

### `car_models`

Seed/catalog data for vehicle lookup and environmental calculations:

| Column | Meaning |
| --- | --- |
| `id` | Identity primary key. |
| `make`, `model` | Vehicle manufacturer and model name. |
| `engine_size_l` | Required positive engine displacement in litres, stored separately from `model`. |
| `fuel_type` | Catalog fuel classification. |
| `consumption_l_100km` | Positive combined fuel consumption in litres per 100 km. |
| `co2_emissions_g_km` | Optional official combined tailpipe CO2 emissions in grams per kilometre; zero is valid for battery-electric vehicles. |
| `release_year` | Optional four-digit model release year, constrained to 1886–2100. |
| `created_at` | Catalog-record creation timestamp. |

`(make, model, fuel_type)` is unique. Null emissions or release year means that the source data does
not provide a reliable value; callers must not interpret null as zero.

The starter catalog is seeded and normalized by `20260920124000_seed_common_car_models.sql` and
`20260920125000_split_car_model_engine_size.sql`. It contains 50 common
low-to-mid-budget models, including every model family the project considered. Values are rounded,
representative combined figures intended for ride-cost and emissions estimates, not regulatory or
vehicle-specific certification. The supplied `co2.csv` informed close matches; older European-market
generations use representative manufacturer-cycle figures. Engine displacement is stored in
`engine_size_l`; model names contain only the model/generation or recognized variant name.

### `cars`

A driver's actual vehicle. It belongs to `owner_id` (`profiles`, cascading delete) and can optionally
reference `car_model_id` (`car_models`, set null on catalog deletion). It snapshots required `make`,
`model`, `fuel_type`, and positive `consumption_l_100km`, plus optional `color` and three-character
alphanumeric `plate_last3`. `seats_total` is 1–8. It has `created_at` and trigger-maintained
`updated_at`.

### `imports`

Stores an imported social post before/after parsing: required nonblank `raw_text`, optional
`source_hint`, object-shaped `parsed_json`, optional 0–1 `confidence`, `spam_flags`, optional
`created_by` profile (set null on profile deletion), and `created_at`.

### `rides`

The central trip offer. A ride links optional `driver_id`, optional `car_id`, required origin and
destination cities, optional city-matched pickup points, `departure_at`, nullable `estimated_duration_minutes` from the route cache, nullable driver-adjusted `duration_minutes` constrained to be at least that estimate, and nullable `duration_estimated_at`, 1–8 `seats_total`, derived
`seats_available`, optional nonnegative `price_per_seat_mkd`, optional `notes`, object-shaped
`details`, `tags`, gender preference, status, source, optional `import_id`, optional `claimed_by`, and
timestamps. Origin and destination cities must differ.

A native ride requires a driver. An imported ride requires an import record. Driver deletion is
restricted; car and claimant deletion set their references null; import deletion is restricted.
Pickup-point composite foreign keys guarantee that each point belongs to its corresponding city.
The Tier 1 demo seed adds 50 deterministic, future published rides distributed across the city
catalog. Their `details.demo_seed` flag distinguishes them from user-created records.

### `bookings`

A passenger's request for seats on a ride. It contains `ride_id`, `passenger_id`, 1–8 `seats`, an
optional message, status, optional `decided_at`, and timestamps. Accepted and declined bookings must
have `decided_at`. A passenger can have only one active (`requested` or `accepted`) booking per ride.
Ride and passenger identity cannot be changed after insertion. Deleting the ride or passenger
cascades to the booking.

### `ride_comments`

Public Q&A on a ride. Each row links a ride and author profile, contains a trimmed 1–2000 character
`body`, and has creation and trigger-maintained update timestamps. Parent deletion cascades.

### `messages`

One message scoped to a ride. `recipient_id = null` means the shared ride room; non-null recipients
are deferred direct-message data and inaccessible through room policies. The body constraint is
1–4000 trimmed characters (chat's application limit is 2000). Sender and any recipient must differ.
Deleting the ride or a referenced participant cascades. No second room/membership table exists.

Only the driver and currently accepted passengers can read room messages. All current members see the whole room history, including messages before acceptance.
Accepted bookings must have a non-null `decided_at` no later than the current statement time.
Cancelled bookings lose access immediately. Cancelled rides retain authorized read-only history.
Sends require the authenticated sender, a real driver, null recipient, a non-cancelled ride, and
`statement_timestamp() <= departure_at + interval '48 hours'` (inclusive, matching chat).
Updates/deletes are revoked. `messages_stamp` overwrites creation timestamps with the database
clock and clears read receipts on every insert, including privileged inserts.

`messages` is added idempotently to `supabase_realtime`. Postgres Changes applies SELECT RLS to
each recipient. Chat history must filter `ride_id` and `recipient_id IS NULL`, order by
`created_at DESC, id DESC`, and use both columns in the older-page cursor. The partial
`messages_room_cursor_idx` supports that exact query and replaces the original conversation index;
Realtime is a refresh signal, not authority. Previously delivered messages cannot be recalled.

### `ratings`

A post-ride rating from `rater_id` to a different `ratee_id`, scoped to `ride_id`. `score` is 1–5,
`note` is optional and at most 1000 characters, and `created_at` records submission. The tuple
`(ride_id, rater_id, ratee_id)` is unique. Related ride/profile deletion cascades.

INSERT RLS requires the authenticated rater and a completed ride: accepted passengers can rate
its driver, and that driver can rate accepted passengers. Self-rating, passenger-to-passenger,
unclaimed rides, and other booking/ride statuses are ineligible. Multiple seats do not multiply
ratings. The unique tuple is the final concurrent-submission guard. Notes submitted by clients
are optional, nonblank when present, trimmed (including surrounding tabs/newlines), and limited
to 1000 characters. Clients cannot supply rating IDs or creation timestamps. No updates/deletes.
Only rater and ratee can SELECT raw detail; anonymous users and unrelated students see no rows.

`profile_rating_summary(target_profile_id)` returns exactly `{ average, count }`, with
`average = null, count = 0` for no ratings. It excludes legacy rows that fail current eligibility
and uses EXISTS so multiple bookings/seats cannot multiply contributions. It exposes no identities,
ride IDs, or notes. This security-definer function has an empty search path and explicit execute
grant only to `authenticated` (besides privileged database roles). The session-bound
boolean helpers `can_read_ride_room`, `can_send_ride_room`, and `can_rate_ride` similarly fix their
search paths and permit authenticated callers only. They never accept a caller-supplied rater.

Rating edits, appeals, moderation UI, and AI spam/safety screening are deferred. Notes are private
feedback, not a moderated reporting channel; render them as escaped text.

### `reports`

A moderation report by `reporter_id`, targeting a user, a ride, or both. It stores a required
trimmed 1–100 character `reason`, optional body up to 2000 characters, and `created_at`. At least one
target is required, and a reporter cannot target themself. Deleting a reporter cascades; deleting a
target user or ride preserves the report and nulls that target.

### `trip_shares`

A public, expiring share link for a booking. It contains `booking_id`, a unique random token,
`expires_at`, and `created_at`; expiry must be later than creation. Booking deletion cascades.

## Relationship map

```text
auth.users 1--1 profiles
profiles 1--* cars  *--0..1 car_models
cities   1--* pickup_points
profiles 1--* rides *--1 cities (origin and destination)
rides    *--0..1 cars
imports  1--* rides (imported rides)
rides    1--* bookings *--1 profiles (passenger)
rides    1--* ride_comments *--1 profiles (author)
rides    1--* messages *--1 profiles (sender and recipient)
rides    1--* ratings *--1 profiles (rater and ratee)
rides    1--* reports; profiles 1--* reports
bookings 1--* trip_shares
```

## Database behavior

- `ai_provider_usage` records one unique provider-attempt UUID, originating operation, user and
  feature, requested/actual model, nullable input/cached-input/output tokens, duration, outcome,
  price version, nullable estimated USD cost, and database recording time. Unknown/missing usage,
  unknown models, and unpriced service tiers keep unknown costs null. Output already includes
  reasoning tokens. A duplicate attempt UUID cannot create a second row. Successful HTTP usage is
  captured before SDK parsing; later pipeline failure does not erase cost. `ai_request_events`
  records quota denials, limiter-store failures, completed/failed/timed-out/cancelled operations,
  and service stops using only identifiers, stable reasons, durations, and timestamps.
  Both enable RLS with no client privileges and grant only service-role reads/inserts. They retain
  35 days of metadata, cascade on Auth deletion, and contain no prompts, images, transcripts, or
  generated content. Accounting failure is logged without raw error content and never reruns AI.
- `ai_policy_versions` preserves database-owned effective timestamps and full validated policy
  snapshots. Initial values are copied at migration time; `record_ai_policy_version()` records
  reviewed updates and stamps their effective time. No API role can read/write policy history.
  It is server-readable configuration history, retained independently of user measurements.

- `ai_admission_features.weight` and the explicit row of `ai_admission_policies` define the continuously refilling allowance. Text imports (`parse`) and screenshot reads including one draft (`screenshot`) each cost **3 points** after `20261130232642_lower_import_allowance_weights.sql`; that data-only migration preserves existing balances, the normal 32-point capacity, and the 6,300-second refill. `admit_ai_operation(text,uuid,uuid)` derives the caller from Auth and serializes duplicate detection, refill, debit and operation insertion per user. `ai_admission_buckets` stores fractional points. `ai_operations` retains the deadline and optional request UUID, unique per user. A screenshot operation reserves one draft upfront. Passing its request UUID to a parse atomically consumes its draft_included flag for the same user and skips a second debit only before admitted_at + one hour. At or after that boundary, admission returns screenshot_expired without consuming the flag, debiting allowance, or inserting an operation. Already admitted drafts may finish after the hour; their normal operation deadline still applies. Existing unused screenshot attempts older than one hour expire immediately when this migration is applied. screenshot_draft_status(uuid) derives ownership from Auth and reports availability/expiry from the same database clock; it has a fixed empty search path and authenticated-only execution. Admission returns the next eligible time if the balance cannot cover another action of the same weight, or the projected full-refill time when that action is still available and the balance is low. The service-only cleanup removes old admissions, usage, events and inactive buckets after 35 days. See [AI rate limiting](../../docs/AI_RATE_LIMITING.md).

- `chat_ai_budgets` stores an Auth user UUID and at most five recent admission timestamps, with
  cascading account deletion, RLS and no public/anonymous/authenticated table privileges.
  `try_chat_ai_request()` derives the identity from `auth.uid()` and takes a row lock before
  pruning admissions older than one minute and admitting up to five requests. Its fixed empty
  search path and authenticated-only execute grant protect a shared budget across rooms/instances.
  It stores no prompts, chat text or AI responses. Missing identities cannot obtain a permit.

- `create_ride_offer(jsonb,jsonb,uuid,boolean)` publishes an offer and selects/creates its owned
  vehicle in one transaction. It derives the driver from `auth.uid()`, verifies import and vehicle
  ownership, validates required fields, and relies on the city/pickup constraints for route integrity.
  A driver-scoped transaction advisory lock serializes simultaneous tab publications. Matching
  complete vehicle details reuse the driver's existing car. A unique index on
  `(driver_id, details->>'submission_id')` plus lookup under that lock makes retries idempotent.
  Different submission IDs remain distinct rides. Both anonymous and PUBLIC execution are revoked.
- `route_estimates` caches ordered city-pair OSRM driving distance and duration snapshots with coordinate and freshness fields. RLS is enabled and all access is revoked from public, anonymous, and authenticated roles; only the server service role may read/write estimates. `guard_ride_timing()` overwrites client-supplied baseline values from a fresh coordinate-matched cache entry on ride insert or route change, and preserves the baseline on other updates. A driver may extend `duration_minutes` up to 1440 minutes; database constraints reject shorter values and fabricated baselines.
- `ride_routing_gate` is a private singleton table with a timestamp and no client table grants.
  `ride_routing_user_usage` is private too: one row per user (`user_id` references `auth.users`,
  deleted with the user) holding the start of the current 5-minute window and the permits taken in it.
  `try_ride_routing_request(p_user_id uuid)` returns `{"status": "granted" | "busy" | "user_limit"}`.
  It first checks the user's window (at most 10 granted permits per 5 minutes; over that it returns
  `user_limit` with `retry_after_ms`, without touching the global slot), then grants at most one
  routing permit per 1.2 seconds app-wide (`busy` otherwise). Only granted permits count towards the
  user's window. Row locks (user row, then gate row) serialize it across app instances. It has a fixed
  empty search path and is server-only: execute is revoked from public, anonymous and authenticated
  roles and granted to `service_role`, so users can't drain the shared permit through the API. Server
  code takes the permit with the admin client for the user in the caller's session
  (`lib/rides/road-distance.ts`). Route-estimate cache hits never take a permit.
  This gate supports the low-volume public OSRM demo; `busy` permits are retried by the UI,
  `user_limit` stops the retries, and unavailable routing leaves optional kilometres manually editable.

- `set_updated_at()` refreshes `updated_at` on updates to `profiles`, `cars`, `rides`, `bookings`,
  and `ride_comments`.
- `guard_booking_identity()` prevents changing a booking's ride or passenger.
- `guard_profile_identity()` prevents changing a profile's `id`. PostgREST upserts write `id` in
  their update branch, so `authenticated` holds UPDATE on that column and this trigger keeps it fixed.
- `sync_ride_seats()` calls `recalculate_ride_seats()` after booking inserts, updates, and deletes.
  Accepted seats are subtracted from ride capacity; zero availability changes `published` to `full`,
  while restored availability changes `full` back to `published`. Overbooking raises a constraint
  error.
- `guard_ride_capacity_change()` rejects capacity below already accepted seats and recalculates
  availability when capacity changes.
- Internal trigger functions use `SECURITY DEFINER`, fixed empty search paths, and revoked public,
  anonymous, and authenticated execute permissions. Only `recalculate_ride_seats(uuid)` appears in
  generated API types, but direct client execution is revoked.

## Keeping this document current

For every database change:

1. Add a new migration; do not rewrite a migration that may already be applied.
2. Update this file's affected enum, table, relationship, and behavior sections.
3. Regenerate `lib/supabase/database.types.ts` from the migrated database.
4. Extend `supabase/tests/` for new invariants and run `npm run test:db` against a local Supabase
   (`supabase start`, then `supabase db reset --local`). Never run the tests against production.

## Shared policy helpers and verification

`can_read_ride_room(uuid, timestamptz)`, `can_send_ride_room(uuid)`, and
`can_rate_ride(uuid, uuid)` derive the viewer from `auth.uid()`, have fixed empty search paths,
and use SECURITY DEFINER to query membership without depending on caller table privileges. PUBLIC
and anon execution is revoked; authenticated execution is granted only for policy checks. The narrow
rating aggregate is also SECURITY DEFINER with explicit grants. No helper accepts a viewer identity.

`schema_smoke.sql` includes `api_privileges.sql`, `profile_contacts.sql` and `rls_policies.sql`, which
check table privileges, contact visibility and every table's policies as `anon` and as signed-in users,
plus `communication_reputation.sql` and `room_policies.sql`, which switch into real PostgreSQL roles and set
JWT subject claims. It tests driver/two passengers/new passengers, denial states, forged data,
immutable rows, send expiry, cancellation, and aggregate privacy. Every fixture rolls back.

Types were regenerated from the migrated hosted PostgreSQL catalog using Supabase's
`@supabase/postgrest-typegen` through a rollback-only transaction. The ratings follow-up migration
restricts writable columns and private-note input without changing the room contract.


AJDE-38 types were regenerated from all repository migrations in disposable local PostgreSQL 16
using `@supabase/postgrest-typegen` 0.6.0. Driver-detail constraints are covered by
`tests/driver_profile_details.sql`, included in the schema smoke suite.
