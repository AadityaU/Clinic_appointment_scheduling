# Phase Explanations

Concise summary of each phase implemented so far.

## Phase 0 — Repository & Monorepo Scaffold
- **What:** Initialized git with the assignment brief, then set up an npm workspaces monorepo with `shared/` (`@clinic/shared`), `server/` (Express + TypeScript + Vitest), and `web/` (Next.js App Router + Tailwind + TanStack Query).
- **Key mechanism:** `web/next.config.ts` rewrites `/api/*` to `API_URL` (`http://localhost:4000` locally) so the browser only talks to one origin, avoiding CORS and third-party cookie issues.
- **Verification:** `GET /api/health` tested via supertest in `server/` and rendered on the home page in `web/`.

## Phase 1 — Database Schema, Constraints & Triggers
- **What:** Defined the Prisma schema (`users`, `providers`, `patients`, `appointments`, `appointment_supporting_providers`, `visit_notes`, `appointment_events`, `alert_dismissals`), exported a singleton `PrismaClient` (`server/src/db.ts`), and wrote SQL migrations.
- **Key database guarantees:**
  - `btree_gist` exclusion constraint (`appointments_no_overlap_excl`) prevents double-booking for the same provider across active, non-cancelled slots.
  - `CHECK` constraints enforce `ends_at > starts_at`, `patient_id` presence for non-`OPEN` appointments, and `cancel_reason` presence when `CANCELLED`.
  - `BEFORE UPDATE OR DELETE` trigger on `appointment_events` enforces an append-only audit log.
  - `pg_trgm` GIN index on `patients.full_name` supports fast case-insensitive patient search.

## Phase 2 — Authentication
- **What:** Added email/password login (`bcryptjs` + signed JWT in an `httpOnly`, `sameSite=lax` cookie via `jose`), `POST /api/auth/logout`, `GET /api/auth/me`, `requireAuth` / `requireRole` middleware, a minimal idempotent seed (2 front-desk + 3 provider accounts), and Next.js `/login` + `middleware.ts` auth guard + `AppShell`.
- **Key security details:**
  - Login always returns a generic `"invalid email or password"` `401` error so attackers cannot enumerate valid emails.
  - Next.js `middleware.ts` redirects unauthenticated requests without `clinic_session` to `/login`, and `(app)/layout.tsx` forwards incoming cookies to `GET /api/auth/me` on the server to verify the session and load the user.

## Phase 3 — Server-Side Permission Policy
- **What:** Implemented pure role/ownership policy functions in `server/src/domain/policy.ts` (`canCreateSlotFor`, `canEditSlot`, `canArchiveSlot`, `canViewAppointment`, `canTransition`, `canReassign`, `canManageCareTeam`, `canWriteNote`, `canEditNote`, plus `assertPolicy` throwing `ForbiddenError` 403) with full matrix tests in `policy.test.ts`.
- **Key rule:** Permissions live on the server as pure functions tested independently of HTTP/DB; front desk manages clinic-wide scheduling/confirmations/reassignments, scheduling providers run their own visits, supporting providers can view and write notes, and only note authors can edit their notes.

## Phase 4 — Appointment Slots & Schedule View
- **What:** Added slot CRUD (`POST /api/slots`, `PATCH /api/slots/:id`), `archive` / `restore`, `reassign` (`FRONT_DESK` only), `request` (`OPEN -> REQUESTED` with existing or new patient), `GET /api/schedule`, and `/api/providers` + `/api/patients` pickers, plus the `/schedule` UI page and modal dialogs.
- **Key mechanisms:**
  - Wall-clock `date` + `startTime` are converted from `CLINIC_TZ` to UTC `timestamptz` on the server via `date-fns-tz`.
  - Overlap pre-checks and Postgres `23P01` exclusion-constraint catches both return a friendly `409 ConflictError`.
  - Every mutation writes its corresponding `appointment_events` row (`CREATED`, `SLOT_EDITED`, `ARCHIVED`, `RESTORED`, `REASSIGNED`, `STATUS_CHANGED`) inside the same `prisma.$transaction`.

## Phase 5 — Appointment Status Workflow
- **What:** Implemented `appointmentStateMachine.ts` (`assertTransition` + `allowedNextStatuses`), `GET /api/appointments/:id` (returning `allowedActions` filtered by policy and state machine), `POST /api/appointments/:id/transition`, and `/appointments/[id]` detail page with action buttons, cancel-reason dialog, and error toasts.
- **Key guarantees:**
  - `NO_SHOW` is allowed only from `CONFIRMED` when `now >= startsAt`; `CANCELLED` is allowed only from `REQUESTED` or `CONFIRMED` with a non-empty reason; illegal moves throw `422 InvalidTransitionError` explaining why.
  - Transitions use an optimistic-concurrency conditional update (`WHERE id = ? AND status = <expected>`) inside a transaction and return `409 ConflictError` if another user changed the status first.

## Phase 6 — Visit Notes & Immutable Timeline
- **What:** Added `GET/POST /api/appointments/:id/notes` (oldest-first, care-team providers only), `PATCH /api/notes/:id` (author only), `GET /api/appointments/:id/timeline` (chronological with actor name/role), and `NotesAndTimeline.tsx` on `/appointments/[id]`.
- **Key guarantee:** Adding a note writes a `NOTE_ADDED` event snapshotting author, time, and text in the same transaction; editing a note only updates `visit_notes` and never alters the append-only event log.

## Phase 7 — Care Team & Supporting Providers
- **What:** Added `POST /api/appointments/:id/supporting`, `DELETE /api/appointments/:id/supporting/:providerId`, `GET /api/me/appointments`, `CareTeamPanel.tsx` on `/appointments/[id]`, and `/my-appointments` for providers.
- **Key details:** Rejects adding the scheduling provider as supporting (`422`), deletes only the join row while keeping `SUPPORT_ADDED`/`SUPPORT_REMOVED` history, and fetches the unified provider list (`SCHEDULING` or `SUPPORTING`) in one paginated SQL query.

## Phase 8 — Server-Side Appointment Search, Filter, Sort & Pagination
- **What:** Added `GET /api/appointments` (`listAppointments` in `server/src/services/appointments.ts`) with zod-validated query params, SQL filtering/sorting/pagination in a single `$transaction`, and `/appointments` UI with URL-driven filters and debounced search.
- **Key details:** Providers are always scoped server-side via `AND` (`providerId` or supporting provider) even when passing `providerId=other`, and `errors.ts` was updated to catch `ZodError` instances thrown by `@clinic/shared` schemas.

## Phase 9 — Bulk Availability Generation & CSV Export
- **What:** Added `expandPattern()` (DST-safe in `CLINIC_TZ`, capped at 1000 slots), `POST /api/slots/bulk` (`FRONT_DESK` only) returning `{ created, skipped }`, `GET /api/schedule/export` (`text/csv`), `/schedule/bulk` pattern builder, and `Export CSV` link on `/schedule`.
- **Key details:** Pre-partitions candidates against existing active bookings in one query, bulk-inserts with `createMany` + `CREATED` events in one transaction, and falls back to per-row inserts if `23P01` still fires concurrently.

## Phase 10 — Dashboard & No-Show Chart
- **What:** Added `GET /api/dashboard` (`server/src/services/dashboard.ts`) with `now` injected, Monday-starting week helpers in `clinicTime.ts`, and the `/` landing dashboard with 4 stat tiles, provider/status breakdowns, and a Recharts 8-week no-show chart.
- **Key details:** All counts and weekly rates (`NO_SHOW / (COMPLETED + NO_SHOW + CHECKED_IN)`, `null` when 0) are aggregated in SQL and scoped to the logged-in provider when role is `PROVIDER`.

## Phase 11 — Unconfirmed Appointment Alerts
- **What:** Added `isAlertVisible()` in `server/src/domain/alerts.ts`, `GET /api/alerts`, `GET /api/alerts/count`, `POST /api/alerts/:appointmentId/dismiss` (`FRONT_DESK` only), `/alerts` UI, and a 60s-polling nav badge in `AppShell.tsx`.
- **Key details:** Computed on read with one SQL `HAVING` query mirroring `isAlertVisible()`: `REQUESTED` appointments within 24h reappear in the final hour if dismissed earlier, and stay hidden if dismissed inside the final hour.

## Phase 12 — Realistic Demo Seed
- **What:** Replaced the minimal seed in `server/prisma/seed.ts` with an idempotent, relative-to-`now` physio clinic dataset (2 front-desk, 4 providers, 60 patients, 119 historical/today/next-24h appointments, and 264 open slots via `bulkCreateSlots()`).
- **Key details:** Uses `TRUNCATE ... CASCADE` to bypass the row-level `BEFORE DELETE` trigger on `appointment_events` safely and varies weekly no-show rates so the 8-week chart has shape.

## Phase 13 — Review & Hardening
- **What:** Audited all 10 goals, added zod validation on `/api/providers` and a JSON 404 handler for `/api/*`, added loading/empty/error states on `/schedule/bulk` and `NotesAndTimeline.tsx`, and added `providerPermissions.test.ts` (`provider cannot…` 403 suite).
- **Key details:** Verified zero `console.log`/TODOs and confirmed `build`, `typecheck`, `lint`, and all 121 unit/route tests pass.











