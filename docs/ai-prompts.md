# AI Prompts

I planned the build with Claude (prompts in the "Planning" section, which I will paste in myself), then built it phase by phase in Antigravity using the starter prompts, reviewing each phase before moving on.

## Planning (with Claude)

*(To be filled by me.)*

## Phase 0 — Repository and Scaffold

### Prompt
> You are helping me build a take-home assignment: a clinic appointment scheduling web app.
> (full text: docs/ANTIGRAVITY_STARTER.md, Part A)

> Load phase 0 from part B of ANTIGRAVITY_STARTER.md file give it to the agent and do as suggested
> In the given repo push the made changes https://github.com/AadityaU/Clinic_appointment_scheduling.git

> it is presenet under subfolder named docs

### What I got
Initialized git with the untouched brief (`fa9524d`), scaffolded the `shared`, `server`, and `web` workspaces (`26ae655`), wired `/api/health` through the Next.js rewrite, added `.env.example` files and `docs/DEVELOPMENT.md`, and pushed to `main`.

### What I corrected
`ANTIGRAVITY_STARTER.md` had been moved into `docs/`, so I pointed the agent to that folder. Verified with `npm run build`, `typecheck`, `lint`, and `vitest` (`health.test.ts` passed).

## Phase 1 — Database Schema

### Prompt
> PHASE 1 — Database schema and migrations (server/ only). No UI yet.
> (full text: docs/ANTIGRAVITY_STARTER.md, Phase 1)

### What I got
Created `server/prisma/schema.prisma`, `0001_init` and `0002_constraints_and_triggers` SQL migrations (`btree_gist` exclusion constraint, `CHECK` constraints, `appointment_events` append-only trigger, `pg_trgm` index), `server/src/db.ts`, and `db.integration.test.ts`.

### What I corrected
Nothing failed in `prisma validate` or `prisma generate`. `db.integration.test.ts` (2 tests) was skipped because no local Postgres or `DATABASE_URL` is configured yet.

## Phase 2 — Authentication

### Prompt
> now I will give the next phase along with it generate the explanation.md file in which it contain the explanation about each Phase that I provided to you in a concise format
> PHASE 2 — Authentication.
> (full text: docs/ANTIGRAVITY_STARTER.md, Phase 2)

### What I got
Added `loginSchema` and `AuthUser` in `shared/`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `requireAuth`/`requireRole` middleware, `server/prisma/seed.ts`, Next.js `/login`, `web/src/middleware.ts`, `AppShell`, and `docs/explanation.md`.

### What I corrected
Nothing failed; verified with `build`, `typecheck`, `lint`, and `auth.test.ts` (5 supertest cases passing with `prisma.user.findUnique` mocked).

## Phase 3 — Permission Policy

### Prompt
> PHASE 3 — Server-side permission policy (Goal 1). server/ only.
> (full text: docs/ANTIGRAVITY_STARTER.md, Phase 3)

### What I got
Implemented pure policy functions in `server/src/domain/policy.ts`, 12 Vitest cases in `policy.test.ts` covering every role/ownership row, and a permission table for `docs/decisions.md`.

### What I corrected
Nothing needed fixing; all 12 unit tests, `typecheck`, `lint`, and `build` passed.

## Phase 4 — Appointment Slots

### Prompt
> PHASE 4 — Appointment slots (Goal 2).
> (full text: docs/ANTIGRAVITY_STARTER.md, Phase 4)

### What I got
Added `shared/src/schemas/slots.ts`, `clinicTime.ts`, `services/slots.ts`, `routes/slots.ts`, `slots.test.ts`, and the `/schedule` page with create/edit, request-booking, and reassign dialogs.

### What I corrected
Nothing failed; verified with `build`, `typecheck`, `lint`, and `slots.test.ts` (6 supertest cases passing with mocked Prisma).

## Phase 5 — Appointment Status Workflow

### Prompt
> PHASE 5 — Appointment status workflow (Goal 4).
> (full text: docs/ANTIGRAVITY_STARTER.md, Phase 5)

### What I got
Added `appointmentStateMachine.ts` (`assertTransition`, `allowedNextStatuses`) with 56 unit tests, `GET /api/appointments/:id`, `POST /api/appointments/:id/transition` with optimistic-concurrency `updateMany`, `appointments.test.ts`, and `/appointments/[id]` UI.

### What I corrected
`slots.test.ts` failed on `POST /api/appointments/:id/reassign` with `401` instead of `403` because both `appointmentsRouter` and `appointmentsSlotRouter` were mounted on `/api/appointments` with their own `requireAuth`, running `requireAuth` twice and exhausting the single-use `mockUserFindUnique` mock. Fixed by applying `requireAuth` once at `app.use("/api/appointments", requireAuth, appointmentsRouter, appointmentsSlotRouter)`; all 85 unit/route tests then passed.

## Phase 6 — Visit Notes and Immutable Timeline

### Prompt
> PHASE 6 — Visit notes (Goal 3) and immutable timeline (Goal 9).
> (full text: docs/ANTIGRAVITY_STARTER.md, Phase 6)

### What I got
Added `shared/src/schemas/notes.ts`, `server/src/services/notes.ts`, `server/src/routes/notes.ts` (`GET/POST /api/appointments/:id/notes`, `PATCH /api/notes/:id`, `GET /api/appointments/:id/timeline`), 5 supertest cases in `notes.test.ts`, and `web/src/components/NotesAndTimeline.tsx` on `/appointments/[id]`.

### What I corrected
Nothing failed; `build`, `typecheck`, `lint`, and all 90 unit/route tests passed (`db.integration.test.ts` still skipped without `DATABASE_URL`).

## Phase 7 — Care Team and Supporting Providers

### Prompt
> PHASE 7 — Care team / supporting providers (Goal 5).
> (full text: docs/ANTIGRAVITY_STARTER.md, Phase 7)

### What I got
Added `shared/src/schemas/careTeam.ts`, `server/src/services/careTeam.ts`, `server/src/routes/careTeam.ts` (`POST /api/appointments/:id/supporting`, `DELETE /api/appointments/:id/supporting/:providerId`, `GET /api/me/appointments`), 6 supertest cases in `careTeam.test.ts`, `CareTeamPanel.tsx` on `/appointments/[id]`, and `/my-appointments` for providers.

### What I corrected
Nothing failed; `build`, `typecheck`, `lint`, and all 96 unit/route tests passed (`careTeam.test.ts` 6/6).

## Phase 8 — Appointment List with Server-Side Search

### Prompt
> PHASE 8 — Appointment list with server-side search (Goal 6).
> (full text: docs/ANTIGRAVITY_STARTER.md, Phase 8)

### What I got
Added `appointmentListQuerySchema` and response types in `shared/`, `listAppointments` and `GET /api/appointments` in `server/`, 2 new supertest cases in `appointments.test.ts`, and `/appointments` with URL-driven filters, debounced search, sortable headers, and pagination.

### What I corrected
`appointments.test.ts` caught a `500` instead of `400` on `pageSize=101` because `err instanceof ZodError` in `server/src/middleware/errors.ts` missed `ZodError` instances thrown by schemas compiled in `@clinic/shared`. Fixed `errors.ts` to also match `err.name === "ZodError" && "issues" in err`; all 100 tests across 9 files (including the 2 Neon DB integration tests) then passed.

## Phase 9 — Bulk Availability Generation and CSV Export

### Prompt
> PHASE 9 — Bulk availability generation + CSV export (Goal 7).
> (full text: docs/ANTIGRAVITY_STARTER.md, Phase 9)

### What I got
Added `shared/src/schemas/bulk.ts`, `expandPattern()` in `server/src/domain/expandPattern.ts` (3 unit tests including DST spring-forward and 1000-slot cap), `bulkCreateSlots` + `exportScheduleCsv` in `server/src/services/bulkSlots.ts`, `POST /api/slots/bulk` and `GET /api/schedule/export` in `routes/slots.ts`, 4 supertest cases in `bulkSlots.test.ts`, `/schedule/bulk`, and the `Export CSV` link on `/schedule`.

### What I corrected
Nothing failed in the Phase 9 code; `build`, `typecheck`, `lint`, and all 105 unit/route tests passed (`db.integration.test.ts` initially timed out at 5s on Neon pooler cold start during the combined run, then passed 2/2 when run directly).

## Phase 10 — Dashboard

### Prompt
> PHASE 10 — Dashboard (Goal 8).
> (full text: docs/ANTIGRAVITY_STARTER.md, Phase 10)

### What I got
Installed `recharts` in `web/`, added `shared/src/schemas/dashboard.ts`, `getClinicWeekBounds` + `getLastNWeekBuckets` in `server/src/lib/clinicTime.ts`, `server/src/services/dashboard.ts`, `GET /api/dashboard`, 4 unit/aggregate tests in `dashboard.test.ts`, and the dashboard landing page at `web/src/app/(app)/page.tsx`.

### What I corrected
`next build` initially failed with `Invariant: no direct app page entry found for /_not-found` from a stale `.next/` directory while `next dev` was active; clearing `web/.next` fixed the build. `typecheck`, `lint`, and all 109 unit/route tests passed.

## Phase 11 — Unconfirmed Appointment Alerts

### Prompt
> PHASE 11 — Unconfirmed appointment alerts (Goal 10).
> (full text: docs/ANTIGRAVITY_STARTER.md, Phase 11)

### What I got
Added `shared/src/schemas/alerts.ts`, `isAlertVisible()` in `server/src/domain/alerts.ts` (4 unit tests), `server/src/services/alerts.ts` (`listAlerts`, `getAlertCount`, `dismissAlert`), `server/src/routes/alerts.ts`, `alerts.test.ts` (2 supertest cases), `alerts.integration.test.ts` (SQL vs `isAlertVisible` agreement against Neon), `/alerts`, and the front-desk-only `Alerts` nav badge in `AppShell.tsx`.

### What I corrected
In `alerts.integration.test.ts`, the initial `beforeAll` and test timed out at Vitest's default 10s/5s against Neon US-East-2, and the `idTooFar` fixture at +25h entered the 24h window when checked at +2h. Raised timeouts to 30s and moved `idTooFar` to +29h; `alerts.integration.test.ts` then passed against Neon, alongside all 115 unit/route tests, `next build`, `typecheck`, and `lint`.

## Phase 12 — Realistic Demo Seed

### Prompt
> PHASE 12 — Realistic demo seed (server/prisma/seed.ts).
> (full text: docs/ANTIGRAVITY_STARTER.md, Phase 12)

### What I got
Rewrote `server/prisma/seed.ts` to wipe with `TRUNCATE ... CASCADE`, seed 2 front-desk users, 4 physio providers, 60 patients, 119 historical/today/next-24h appointments (varying weekly no-show rates, visit notes, supporting providers, and full `appointment_events`), and 264 open slots over the next 2 weeks via `bulkCreateSlots()`.

### What I corrected
`npx prisma db seed` timed out at 5s on Neon pooler's default connect timeout; adding `connect_timeout=30` to `DATABASE_URL` in `server/.env` fixed it and the seed completed cleanly.

## Phase 13 — Review and Hardening

### Prompt
> PHASE 13 — Review and hardening. Don't add features.
> (full text: docs/ANTIGRAVITY_STARTER.md, Phase 13)

### What I got
Audited all 10 goals, Express routes, and web UI states. Added `providersQuerySchema` zod validation and a JSON 404 `/api` fallback (`6fb682e`), added loading/empty/error states on `/schedule/bulk` and `NotesAndTimeline.tsx` (`ef550de`), and added the 6-case `provider cannot…` 403 supertest suite in `providerPermissions.test.ts` (`8bd90cf`).

### What I corrected
The initial audit found `GET /api/providers` reading `req.query.all` without zod, unmatched `/api/*` paths returning HTML 404s instead of JSON `{ error, message }`, and missing loading/error states on `/schedule/bulk` and `NotesAndTimeline.tsx`. After fixing those, `npm run build`, `typecheck`, `lint`, and all 121 unit/route tests passed.








