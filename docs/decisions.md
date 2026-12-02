# Decisions

## 1. Split Express API (`server/`) and Next.js (`web/`) with `/api/*` rewrite
- **Chose:** Separate Express API and Next.js App Router, with `web/next.config.ts` rewriting `/api/:path*` to `API_URL` and compiling `@clinic/shared` to CommonJS (`dist/`).
- **Rejected:** Next.js Route Handlers calling Prisma directly, or CORS with cross-site cookies.
- **Why:** Keeps all business logic in one Express service while making the `clinic_session` cookie first-party on the web origin.

## 2. Slots and appointments in one `appointments` table
- **Chose:** One `appointments` table where an unbooked slot has `status = OPEN` and `patient_id = NULL`, moving to `REQUESTED` when a patient attaches.
- **Rejected:** Separate `availability_slots` and `appointments` tables.
- **Why:** Prevents a slot and its booked appointment from drifting out of sync, and lets one `btree_gist` exclusion constraint guard both.

## 3. Double-booking enforced in Postgres plus app pre-check
- **Chose:** `EXCLUDE USING gist (provider_id WITH =, tstzrange(starts_at, ends_at) WITH &&) WHERE (archived_at IS NULL AND status <> 'CANCELLED')` in `0002_constraints_and_triggers`, paired with an app-level pre-check in `server/src/services/slots.ts`.
- **Rejected:** Application-only overlap queries.
- **Why:** App queries race under concurrent inserts; `23P01` guarantees uniqueness in Postgres while the pre-check gives a readable `409` message (`"<Provider> already has a slot overlapping HH:mm–HH:mm on d MMM"`).

## 4. Role permission matrix in pure domain functions
- **Chose:** Pure functions in `server/src/domain/policy.ts` called at the top of every service function, with `web/` reading `GET /api/auth/me` only to decide what to show.
- **Rejected:** Ad-hoc role checks inside Express route handlers or UI-only hiding.
- **Why:** Every rule is unit-tested in `policy.test.ts` without HTTP or DB setup.

| Action | Front Desk | Scheduling Provider | Supporting Provider | Unrelated Provider |
|---|---|---|---|---|
| Create / edit / archive slot | Any provider | Own `providerId` only | No | No |
| View appointment | All | Yes | Yes | No |
| Transition → `CONFIRMED` | Yes | No | No | No |
| Transition → `CHECKED_IN` / `COMPLETED` / `NO_SHOW` | No | Yes | No | No |
| Transition → `CANCELLED` | Yes | Yes | No | No |
| Reassign provider | Yes | No | No | No |
| Manage care team | Yes | Yes | No | No |
| Write visit note | No | Yes | Yes | No |
| Edit visit note | No | Author only | Author only | No |

## 5. Optimistic concurrency on appointment status transitions
- **Chose:** `prisma.appointment.updateMany({ where: { id, status: appt.status }, ... })` inside `prisma.$transaction` in `server/src/services/appointments.ts`, throwing `409 ConflictError` if `count === 0`.
- **Rejected:** Unconditional `update({ where: { id } })` or `SELECT ... FOR UPDATE`.
- **Why:** Prevents two users from applying conflicting transitions without raw SQL row locks.

## 6. Snapshot note text in `NOTE_ADDED` without mutating it on edit
- **Chose:** `addNote` in `server/src/services/notes.ts` writes a `NOTE_ADDED` event with `{ noteId, authorName, writtenAt, text }`; `editNote` updates `visit_notes.body` only and leaves the original `NOTE_ADDED` event untouched (with `NOTE_EDITED` deferred unless requested).
- **Rejected:** Updating the earlier `NOTE_ADDED` event (blocked by the DB trigger anyway) or adding a `NOTE_EDITED` enum migration immediately.
- **Why:** Preserves a strictly append-only timeline of what was originally written while keeping the schema clean until we decide whether edits also need timeline entries.

## 7. Single-query unified provider list and `?all=true` provider picker
- **Chose:** `getMyAppointments` uses one Prisma `findMany` + `count` with `OR: [{ providerId }, { supportingProviders: { some: { providerId } } }]` and derives `myRole` per row; `GET /api/providers?all=true` lets scheduling providers pick colleagues for care teams while default `GET /api/providers` stays scoped to self for slot creation.
- **Rejected:** Running two queries (scheduled + supporting) and merging/paginating in JS, or exposing all providers in the slot-creation dropdown.
- **Why:** Single-query pagination stays accurate in SQL, and keeping default `GET /api/providers` scoped prevents providers from seeing other providers in the slot-creation form.

## 8. Whitelisted sort map and `AND` provider scoping in `/api/appointments`
- **Chose:** `buildOrderBy` in `server/src/services/appointments.ts` maps `"startsAt" | "status" | "provider"` to static Prisma `orderBy` objects, and provider scoping is added to `AND` alongside any `providerId` query filter.
- **Rejected:** Dynamic property lookup or overriding `providerId` when a provider passes `providerId=other`.
- **Why:** Eliminates arbitrary sort injection and ensures a provider passing `providerId=other` still only sees appointments where they are a supporting provider, never unrelated clinic rows.

## 9. Bulk slot `createMany` with per-row `23P01` fallback and 1000-slot cap
- **Chose:** `expandPattern()` caps expansion at 1000 slots (`422`), `bulkCreateSlots` pre-partitions candidates against one range query and inserts via `createMany`, falling back to per-row inserts if a concurrent `23P01` exclusion error still occurs.
- **Rejected:** Always inserting row-by-row (slow on Neon/Supabase) or failing the entire batch on a single collision.
- **Why:** Keeps normal bulk runs to two `createMany` statements (`appointments` + `appointment_events`) while still returning a per-slot skip report under race conditions.

## 10. SQL aggregates and `date_trunc` in `CLINIC_TZ` for `/api/dashboard`
- **Chose:** Run `count` and `groupBy` via Prisma plus one `$queryRaw` using `date_trunc('week', starts_at AT TIME ZONE ...)` and `COUNT(*) FILTER (...)`, excluding `OPEN` and `CANCELLED` from `appointmentsToday`.
- **Rejected:** Loading 8 weeks of appointment rows into Node.js and grouping in JS.
- **Why:** Keeps memory constant as appointments grow and aligns Monday week boundaries in Postgres with `getClinicWeekBounds`.

## 11. Dismissal inside the final hour keeps the alert dismissed
- **Chose:** An `alert_dismissals` row created before `starts_at - 1h` is overridden once `now >= starts_at - 1h`, while a dismissal created inside the final hour keeps the alert hidden.
- **Rejected:** Making final-hour alerts non-dismissible (so they stay in the badge until confirmed or past start).
- **Why:** If front desk actively dismisses an alert inside the final hour, they have already acknowledged it; both SQL (`HAVING`) and `isAlertVisible()` share this exact rule.

## 12. `TRUNCATE ... CASCADE` in `seed.ts` instead of disabling the event trigger
- **Chose:** `TRUNCATE TABLE ... RESTART IDENTITY CASCADE` at the start of `server/prisma/seed.ts` so reseeding wipes all tables cleanly.
- **Rejected:** `ALTER TABLE appointment_events DISABLE TRIGGER appointment_events_immutable` followed by `DELETE` and re-enabling.
- **Why:** `TRUNCATE` does not fire row-level `BEFORE DELETE` triggers, requires no `ALTER TABLE` privilege, and cannot accidentally leave the immutability trigger disabled if the seed fails mid-run.
- **Later reversed:** In Phase 2, `seed.ts` originally used `upsert` per user/provider without wiping existing rows. In Phase 12, I reversed that to `TRUNCATE ... CASCADE` + relative-to-`now` data so re-running the seed never leaves stale past appointments or duplicate alerts behind.







