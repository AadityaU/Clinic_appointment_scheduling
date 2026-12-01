# Antigravity Starter Kit — Clinic Appointment Scheduling (Take-home 06)

**Stack:** Node.js + Express + TypeScript (API) · Next.js + TypeScript (frontend) · PostgreSQL + Prisma

How to use this file:

1. **Part A** is the master context. Paste it as your **first message** to the agent, or save it as a
   workspace rule file if your Antigravity setup supports one. Every later prompt depends on it.
2. **Part B** has the phase prompts. Paste them **one at a time**, in order. Each phase ends with a
   commit and a stop. Read the diff, run the app, then send the next phase.
3. **Part C** is your own checklist. The reviewers will question you on this code, so don't skip it.

Copy every prompt you send, plus what went wrong, into `docs/ai-prompts.md` as you go. The brief
requires the prompts you *actually* used, including at least one that produced bad output.

---

## PART A — Master context prompt (send first)

```
You are helping me build a take-home assignment: a clinic appointment scheduling web app.
The full brief is in README.md in this workspace. Read README.md, SUBMISSION.md and every file
in docs/ now, before doing anything else, and treat README.md as the source of truth.

## How we will work
- We build in numbered PHASES. I will send one phase at a time. Do ONLY that phase.
- At the end of each phase:
  1. Run the type-check, the linter and the tests for every package touched, and fix any failures.
  2. Make ONE git commit (or at most 2-3 small commits if the phase has clearly separate steps,
     e.g. one for server, one for web) using Conventional Commit messages
     (feat(server):, feat(web):, fix:, chore:, test:, docs:, refactor:).
  3. STOP and reply with: what you built, files changed, how I can verify it manually,
     any decision you made that I should record in docs/decisions.md (with the alternative
     you rejected and why), and anything you were unsure about.
- Never squash, rewrite or force-push git history. Never commit .env files or secrets.
- Do not start the next phase until I send it. Do not build stretch features unless I ask.
- Do not write docs/architecture.md, schema.md, plan.md or decisions.md in final form. I write
  those in my own words. When I ask, you may draft bullet notes that I will rewrite.
- Prefer simple, readable code over clever code. I must be able to explain every line in an
  interview. Add short comments only where a business rule is enforced
  (e.g. "// Rule 4: No Show only from Confirmed and only after start time").

## Stack (fixed unless I say otherwise)
- Monorepo with npm workspaces:
    server/  — Node.js + Express + TypeScript (the API; ALL business logic lives here)
    web/     — Next.js (App Router) + TypeScript (UI only, no business logic, no DB access)
    shared/  — TypeScript package: zod request schemas, enums (Role, AppointmentStatus),
               and response types used by both server and web.
- Database: PostgreSQL (Supabase free tier), Prisma ORM in server/. Raw SQL migrations where
  Prisma can't express a constraint (exclusion constraint, triggers).
- Auth: email + password, bcrypt hashes, a signed httpOnly session cookie (JWT via jose),
  issued by Express. No third-party auth provider.
- Same-origin trick: web/next.config uses `rewrites` to proxy /api/* to the Express server
  (API_URL env var). The browser only ever talks to the web origin, so the cookie is
  first-party and no CORS or third-party-cookie problems arise in production.
  Next server components that fetch data forward the incoming cookie to the API.
- web/: Tailwind CSS, a small component set (shadcn/ui is fine), TanStack Query for client-side
  data fetching/mutations, Recharts for charts.
- server/: express, zod (validate every request body/query), helmet, cookie-parser,
  pino (logging). Tests: Vitest + supertest.
- Time: store all timestamps as timestamptz in UTC. The clinic has ONE timezone from the env var
  CLINIC_TZ (e.g. "Asia/Kolkata"). Convert at the edges only (forms, display, CSV, "today", "this week").
- All "now"-dependent logic (No Show eligibility, alerts, dashboard) takes `now: Date` as a
  parameter so it can be unit-tested. Never call new Date() deep inside rule functions.

## Server architecture rules (server/src)
- routes/*        : thin Express routers. Parse with zod, read req.user (set by auth middleware),
                    call a service, return JSON. No business logic here.
- services/*      : all business logic and all DB writes. Every service function takes the acting
                    user (`actor`) as its first argument and checks permissions itself.
- domain/policy.ts                 : pure permission functions (canCreateSlotFor, canTransition, ...).
- domain/appointmentStateMachine.ts: pure status-transition rules, with tests.
- middleware/auth.ts  : verifies the cookie, attaches req.user. requireRole(...roles) helper.
- middleware/errors.ts: ONE error handler mapping domain errors to HTTP:
    ValidationError 400, Unauthenticated 401, ForbiddenError 403, NotFound 404,
    ConflictError 409, InvalidTransitionError 422 — always JSON { error: CODE, message: "human text" }.
- Permission checks are NEVER UI-only. The web app may hide buttons, but the server must reject
  the call anyway.
- Every status change, care-team change, cancellation and visit-note addition writes an
  appointment_events row IN THE SAME DB TRANSACTION as the change itself.

## Web architecture rules (web/src)
- lib/api.ts: one typed fetch wrapper that calls /api/*, includes credentials, and throws an
  ApiError carrying the server's { error, message }. Server error messages are shown to the user as-is.
- Use types and zod schemas from shared/ for forms and responses. Don't redefine them.
- The web app never decides permissions. It reads the user's role from GET /api/auth/me only to
  decide what to SHOW.

## Domain model decisions (already made, keep them)
- Roles: FRONT_DESK, PROVIDER. A PROVIDER user is linked 1:1 to a providers row.
- A slot and an appointment are the SAME record (table `appointments`). A slot is an
  appointment row with status OPEN and no patient. "Requesting" a slot attaches a patient and
  moves it OPEN -> REQUESTED.
- Statuses: OPEN, REQUESTED, CONFIRMED, CHECKED_IN, COMPLETED, NO_SHOW, CANCELLED.
- Allowed transitions (anything else is rejected with a message saying WHY):
    OPEN -> REQUESTED            (patient attached)
    REQUESTED -> CONFIRMED
    CONFIRMED -> CHECKED_IN
    CHECKED_IN -> COMPLETED
    CONFIRMED -> NO_SHOW         (only if now >= scheduled start)
    REQUESTED|CONFIRMED -> CANCELLED (reason required, non-empty)
  CHECKED_IN, COMPLETED, NO_SHOW and CANCELLED can never be cancelled.
- Slots are editable (provider/date/time/duration) only while OPEN. Archiving sets archived_at.
  Restoring clears it. Archived rows drop out of schedules and lists but keep all history.
- Double-booking prevention lives in the DATABASE: a Postgres exclusion constraint
  (btree_gist) on (provider_id, tstzrange(starts_at, ends_at)) WHERE archived_at IS NULL AND
  status <> 'CANCELLED'. Application code also pre-checks to give a friendly message.
- appointment_events is append-only: a DB trigger raises an error on UPDATE or DELETE, and
  there is no API that edits or deletes events, for any role.
- Visit notes: belong to exactly one appointment, editable only by their author. Adding a note
  writes a NOTE_ADDED event that snapshots the author, time and text.
- Alerts are COMPUTED ON READ (no cron job), from appointments + an alert_dismissals table.
```

---

## PART B — Phase prompts (send one at a time)

### Phase 0 — Repository and scaffold

```
PHASE 0 — Repository setup and scaffold.

1. `git init`. The FIRST commit must contain only the untouched assignment files
   (README.md, SUBMISSION.md, docs/*, .gitignore). Message: "docs: add assignment brief and doc stubs".
2. Root package.json with npm workspaces ["server", "web", "shared"] and root scripts:
   dev (runs server + web concurrently), build, lint, typecheck, test.
3. shared/: TypeScript package exporting enums (Role, AppointmentStatus) and an empty
   schemas/ folder. Both server and web must import it via the workspace name "@clinic/shared".
4. server/: Express + TypeScript (tsx for dev, tsc for build), a GET /api/health route,
   the error-handling middleware skeleton, Vitest + supertest with one health test.
   Add Prisma, zod, bcryptjs, jose, cookie-parser, helmet, pino, date-fns, date-fns-tz.
5. web/: Next.js App Router + TypeScript + Tailwind + ESLint. Configure rewrites so /api/* is
   proxied to process.env.API_URL (default http://localhost:4000). Add TanStack Query.
   A home page that calls /api/health and shows the result, proving the proxy works.
6. .env.example files: server/.env.example (DATABASE_URL, DIRECT_URL, SESSION_SECRET, CLINIC_TZ,
   PORT) and web/.env.example (API_URL). No real values. Make sure .env files are gitignored.
7. docs/DEVELOPMENT.md: how to install and run locally.
Commit: "chore: scaffold monorepo (Express API, Next.js web, shared package)".
Stop and report.
```

### Phase 1 — Database schema

```
PHASE 1 — Database schema and migrations (server/ only). No UI yet.

Create the Prisma schema and migrations for:
- users (id, email unique, password_hash, name, role enum FRONT_DESK|PROVIDER, created_at)
- providers (id, user_id unique nullable FK, display_name, specialty, active)
- patients (id, full_name, phone, email nullable, created_at)
- appointments (id, provider_id FK, patient_id FK nullable, starts_at timestamptz,
  ends_at timestamptz, duration_minutes, status enum, cancel_reason nullable,
  archived_at nullable, created_by FK users, created_at, updated_at)
  CHECK ends_at > starts_at; CHECK status='OPEN' OR patient_id IS NOT NULL;
  CHECK status<>'CANCELLED' OR cancel_reason IS NOT NULL.
- appointment_supporting_providers (appointment_id, provider_id, added_by, added_at),
  composite PK. (Rejecting the scheduling provider as a supporting provider is app-level.)
- visit_notes (id, appointment_id FK, author_user_id FK, body text, created_at, updated_at)
- appointment_events (id, appointment_id FK, actor_user_id FK, type enum
  [CREATED, STATUS_CHANGED, CANCELLED, SUPPORT_ADDED, SUPPORT_REMOVED, NOTE_ADDED,
  ARCHIVED, RESTORED, REASSIGNED, SLOT_EDITED], from_status, to_status, payload jsonb,
  created_at)
- alert_dismissals (id, appointment_id FK, dismissed_by FK, dismissed_at)

Add a raw SQL migration for:
- CREATE EXTENSION btree_gist; plus the exclusion constraint described in the master context.
- A trigger on appointment_events that raises an exception on UPDATE or DELETE.
- (Optional) pg_trgm extension + trigram index on patients.full_name.

Indexes: appointments(provider_id, starts_at), appointments(status, starts_at),
appointment_events(appointment_id, created_at).

Create server/src/db.ts exporting a single PrismaClient.
Write an integration test (against a local/test DB) proving that (a) an overlapping slot insert
fails and (b) updating an event row fails.
Commit: "feat(server): schema, double-booking exclusion constraint, append-only event log".
Stop and explain each constraint in 1-2 lines so I can write docs/schema.md.
```

### Phase 2 — Authentication

```
PHASE 2 — Authentication.

server/:
- POST /api/auth/login (zod: email, password). bcrypt verify, then set a signed httpOnly cookie
  (sameSite=lax, secure in production) holding userId + role. Generic "invalid email or password"
  error, never revealing which one was wrong.
- POST /api/auth/logout, GET /api/auth/me (returns id, name, role, providerId).
- middleware/auth.ts: requireAuth (401) and requireRole(...roles) (403). Attach req.user,
  with a typed Express Request augmentation.
- A minimal seed: 2 front-desk users and 3 provider users (each linked to a providers row),
  password from env SEED_PASSWORD (default "Demo@1234" locally).
- supertest tests: login ok, wrong password 401, /me without cookie 401.

web/:
- /login page with form and server error display.
- An auth guard: Next middleware.ts redirects to /login when the session cookie is absent; the
  app layout calls /api/auth/me (forwarding cookies) to get the user.
- App shell: nav with user name + role, logout button.
Commit(s): "feat(server): email/password auth with signed session cookie",
           "feat(web): login page, auth guard and app shell".
Stop and report.
```

### Phase 3 — Permission policy

```
PHASE 3 — Server-side permission policy (Goal 1). server/ only.

Create server/src/domain/policy.ts with pure functions and Vitest tests:
- canCreateSlotFor(actor, providerId): FRONT_DESK any; PROVIDER only own provider_id.
- canEditSlot / canArchiveSlot: same rule as above, based on the slot's provider.
- canViewAppointment(actor, appt, supportingIds): FRONT_DESK all; PROVIDER if scheduling
  provider OR supporting provider.
- canTransition(actor, appt, toStatus): FRONT_DESK can confirm and cancel any appointment.
  PROVIDER can act only on appointments where they are the scheduling provider
  (check-in, complete, no-show, cancel their own). Supporting providers: view + notes only.
- canReassign(actor): FRONT_DESK only. Providers can never reassign away from themselves.
- canManageCareTeam(actor, appt): FRONT_DESK, or the scheduling provider.
- canWriteNote(actor, appt): a provider on the care team (scheduling or supporting).
- canEditNote(actor, note): only the note's author.
Services throw ForbiddenError(message). The error middleware maps it to 403 + message.
Tests must cover every row of this matrix.
Commit: "feat(server): role-based permission policy with tests".
Stop. Give me a permission table I can paste into docs/decisions.md.
```

### Phase 4 — Slots

```
PHASE 4 — Appointment slots (Goal 2).

server/ (services/slots.ts + routes/slots.ts):
- POST /api/slots: provider, date, start time (in CLINIC_TZ), duration. Server computes
  starts_at/ends_at. Providers may only create for themselves.
- PATCH /api/slots/:id: edit ONLY while status=OPEN (409 with a clear message otherwise).
- POST /api/slots/:id/archive and /restore.
- POST /api/appointments/:id/reassign (FRONT_DESK only), allowed for OPEN/REQUESTED/CONFIRMED.
  Writes a REASSIGNED event.
- POST /api/slots/:id/request: attach an existing or new patient, OPEN -> REQUESTED.
- GET /api/schedule?date=YYYY-MM-DD: slots for that day grouped by provider (providers see
  only their own).
- GET /api/providers, GET /api/patients?q= (for pickers).
- Catch the exclusion-constraint violation (Postgres 23P01) and throw ConflictError:
  "Dr X already has a slot overlapping 10:00–10:30 on 12 Dec".
- Every write emits the right appointment_events row in the same transaction.
- supertest tests for: provider creating a slot for another provider (403), overlap (409),
  edit after request (409).

web/:
- Schedule page: date picker, one column per provider. Create-slot dialog (a provider sees
  only themselves in the provider select). Edit/archive/restore/request actions, "show archived" toggle.
Commit(s): "feat(server): slot CRUD, archive/restore, reassign, request",
           "feat(web): schedule view and slot management".
Stop and report.
```

### Phase 5 — Status state machine

```
PHASE 5 — Appointment status workflow (Goal 4).

server/:
- domain/appointmentStateMachine.ts: a pure function
  assertTransition(from, to, { now, startsAt, cancelReason }) that throws
  InvalidTransitionError with a human-readable reason, e.g.
  "Cannot mark No Show: the appointment starts at 15:00 and it is only 14:10",
  "Cannot cancel: the patient has already checked in",
  "Cannot move from Requested to Completed: it must be Confirmed and Checked In first".
  Also export allowedNextStatuses(appt, now) so the API can tell the UI which actions are valid.
- Exhaustive Vitest tests: every (from,to) pair, No Show before/after start time,
  cancel with empty/whitespace reason.
- POST /api/appointments/:id/transition { to, reason? } → service in one transaction:
  load row, check policy + state machine, then
  UPDATE ... WHERE id=? AND status=<expected>. If 0 rows are updated, ConflictError "status
  changed by someone else, refresh". Insert a STATUS_CHANGED or CANCELLED event.
- GET /api/appointments/:id returns the appointment + allowedActions for the current user.

web/:
- Appointment detail page: shows only the allowedActions buttons, a cancel dialog with a required
  reason, and server error messages displayed verbatim (toast).
Commit(s): "feat(server): enforced appointment state machine with tests",
           "feat(web): appointment detail page with status actions".
Stop and report.
```

### Phase 6 — Visit notes and timeline

```
PHASE 6 — Visit notes (Goal 3) and immutable timeline (Goal 9).

server/:
- POST /api/appointments/:id/notes (care-team provider), PATCH /api/notes/:id (author only).
  GET notes ordered oldest-first. Adding a note writes a NOTE_ADDED event with an author,
  time and text snapshot. Editing a note does NOT change the earlier event (optionally add
  NOTE_EDITED. Tell me the trade-off and I'll decide).
- GET /api/appointments/:id/timeline: every event in chronological order with actor name + role.
- There are NO update/delete routes for events. Add a test that tries prisma.appointmentEvent.update
  and expects the DB trigger to reject it.

web/:
- Notes section on the appointment page (add, and edit for your own notes).
- Timeline panel with readable lines: "Status Requested → Confirmed by Priya (front desk)",
  "Cancelled by Dr Rao — reason: patient travelling", "Dr Mehta added as supporting provider",
  "Note added by Dr Rao", timestamps in CLINIC_TZ.
Commit(s): "feat(server): visit notes and append-only timeline API",
           "feat(web): notes and timeline on appointment page".
Stop and report.
```

### Phase 7 — Care team

```
PHASE 7 — Care team / supporting providers (Goal 5).

server/:
- POST /api/appointments/:id/supporting { providerId } and
  DELETE /api/appointments/:id/supporting/:providerId (policy: canManageCareTeam). Each writes
  SUPPORT_ADDED / SUPPORT_REMOVED. The scheduling provider can't be added as supporting (422).
  (The DELETE only removes the join row. The event log keeps the history.)
- GET /api/me/appointments: ONE list for the logged-in provider of appointments where they are
  the scheduling provider OR a supporting provider, with a `myRole` field. A single SQL query
  (OR provider_id / EXISTS on join table), paginated. Not two lists merged in JS.

web/:
- Care-team section on the appointment page (add/remove with a provider picker).
- "My appointments" page for providers showing the myRole column.
Commit: "feat: supporting providers and unified provider appointment list".
Stop and report.
```

### Phase 8 — Search, filter, sort, paginate

```
PHASE 8 — Appointment list with server-side search (Goal 6).

server/:
- GET /api/appointments?q=&providerId=&status=&from=&to=&sort=startsAt|status|provider
  &dir=asc|desc&page=&pageSize= (zod-validated, pageSize max 100).
- Everything in SQL via Prisma: case-insensitive contains (or trigram) on patient name, filters,
  whitelisted sort fields (never interpolate a raw sort string), offset pagination, count() in
  the same $transaction → { items, total, page, pageSize }.
- Providers are automatically scoped to their own + supporting appointments (server-side).
- Exclude archived by default (includeArchived=true for front desk).
- supertest test: a provider can't see another provider's appointments even when passing
  providerId=other.

web/:
- Appointments page: debounced search box, filters, sortable column headers, pagination
  "Showing 21–40 of 137". Filter state lives in the URL query string. TanStack Query keyed on params.
Commit(s): "feat(server): server-side appointment search, filters, sort, pagination",
           "feat(web): appointment list with URL-driven filters".
Stop and report.
```

### Phase 9 — Bulk generation and CSV export

```
PHASE 9 — Bulk availability generation + CSV export (Goal 7).

server/ — bulk generation (FRONT_DESK only), POST /api/slots/bulk:
- Input: providerId, fromDate, toDate, weekly pattern e.g.
  [{ weekday: "MON", start: "09:00", end: "12:00" }, ...], slotDurationMinutes.
- Pure function expandPattern() in domain/ with unit tests: expands into concrete slots in
  CLINIC_TZ (DST-safe). Cap the total (e.g. 1000) and reject above that with 422.
- One query to load existing overlapping non-archived, non-cancelled appointments for that
  provider in the range. Partition candidates into toCreate / skipped. Insert toCreate with
  createMany inside a transaction. If 23P01 still happens (race), fall back to per-row
  insert and move failures to skipped.
- Response: { created: [...], skipped: [{ startsAt, reason, conflictingAppointmentId }] }.

server/ — CSV: GET /api/schedule/export?date=YYYY-MM-DD[&providerId=] → text/csv with
Content-Disposition attachment. Columns: time, provider, patient, status, duration,
supporting providers. Escape commas/quotes/newlines properly. Providers can export only their own.

web/:
- Bulk-generate page: weekday/time-block pattern builder, date range, a preview count, and a
  result screen "Created 42, skipped 3" with a table of the skipped ones.
- "Export CSV" button on the schedule page (a plain link to /api/schedule/export).
Commit(s): "feat(server): recurring slot generation with skip report and CSV export",
           "feat(web): bulk generation form and CSV export".
Stop and report.
```

### Phase 10 — Dashboard

```
PHASE 10 — Dashboard (Goal 8).

server/ — services/dashboard.ts with `now` injected, GET /api/dashboard:
- Tiles: appointments today, patients currently CHECKED_IN, no-shows this week,
  confirmed upcoming (CONFIRMED and starts_at > now).
- Breakdown by provider and by status.
- No-show rate per week for the last 8 weeks:
  rate = NO_SHOW / (COMPLETED + NO_SHOW + CHECKED_IN) for appointments starting in that week,
  null when the denominator is 0.
- "Today"/"week" boundaries computed in CLINIC_TZ. Weeks start Monday.
- All aggregates in SQL (groupBy / $queryRaw with date_trunc AT TIME ZONE), not JS over all rows.
- Providers get the dashboard scoped to their own appointments. Front desk sees the whole clinic.
- Unit test the week-boundary helper and one aggregate against seeded fixtures.

web/:
- Landing page after login: 4 stat tiles, breakdown tables/bars, a Recharts chart of the
  8-week no-show rate (show "–" for null weeks, and the rate definition in a tooltip).
Commit(s): "feat(server): dashboard aggregates", "feat(web): dashboard page and no-show chart".
Stop and report.
```

### Phase 11 — Unconfirmed alerts

```
PHASE 11 — Unconfirmed appointment alerts (Goal 10).

Rule (computed on read, no cron):
- Candidate: status=REQUESTED, not archived, now < starts_at <= now + 24h.
- Visible if there is NO dismissal, OR (now >= starts_at - 1h AND the latest dismissal was made
  before starts_at - 1h). In other words, once inside the final hour, an earlier dismissal no
  longer hides it.
- A dismissal made INSIDE the final hour: tell me the two reasonable behaviours and implement the
  one I pick (default: it stays dismissed, since the user saw it inside the final hour).

server/:
- Pure function isAlertVisible(appt, dismissals, now) in domain/ with tests covering:
  25h out (not shown), 23h out (shown), dismissed at 5h out (hidden at 3h, shown again at 59min),
  confirmed afterwards (gone), past start (gone).
- GET /api/alerts (list) and GET /api/alerts/count: ONE SQL query mirroring the same logic.
  Add a test that the SQL and the pure function agree on seeded fixtures.
- POST /api/alerts/:appointmentId/dismiss. All alert routes are FRONT_DESK only (403 for providers).

web/:
- Alerts page with Dismiss buttons, and a count badge in the nav visible only to front desk
  (TanStack Query, refetch every 60s and on window focus).
Commit(s): "feat(server): unconfirmed alerts with dismissal and final-hour reappearance",
           "feat(web): alerts page and nav badge".
Stop and report.
```

### Phase 12 — Demo seed data

```
PHASE 12 — Realistic demo seed (server/prisma/seed.ts).

Make it idempotent (it wipes and reseeds, so it's safe to re-run) and build data RELATIVE TO NOW so
the demo always looks alive:
- 2 front-desk users, 4 providers (physio clinic), ~60 patients with realistic names.
- ~10 weeks of history: mostly COMPLETED, some NO_SHOW (vary the rate per week so the chart
  has a shape), some CANCELLED with reasons, visit notes on completed ones.
- Today: a mix of CONFIRMED, 2-3 CHECKED_IN, some COMPLETED earlier today.
- Next 24h: 4-5 REQUESTED so alerts show; one starting within the hour.
- Next 2 weeks: open slots generated via the same expandPattern() used by bulk generation.
- Some appointments with supporting providers.
- Events for all of this so timelines are populated (write through the services where
  practical, not as fake rows. Note the event trigger blocks DELETE, so the wipe step must
  TRUNCATE ... CASCADE or temporarily disable the trigger. Tell me which you chose and why).
Print the demo credentials at the end.
Commit: "chore(seed): realistic demo data relative to current date".
Stop and report.
```

### Phase 13 — Hardening pass

```
PHASE 13 — Review and hardening. Don't add features.

Go through all 10 goals in README.md one by one. For each, tell me which server file(s) and web
page(s) implement it and whether any part of the exact wording isn't met. Then fix gaps:
- Every Express route: zod validation, auth middleware, consistent { error, message } shape.
- supertest suite "provider cannot…": create a slot for another provider, reassign, view another
  provider's appointment, dismiss an alert, export another provider's CSV, edit someone
  else's note. All must be 403.
- Web: loading/empty/error states everywhere, server messages displayed to the user.
- Remove dead code and console.logs. Make sure `npm run build` passes for all workspaces.
Make small separate commits per fix (fix: ...). Stop and give me the goal-by-goal table so
I can fill in the SUBMISSION.md checklist.
```

### Phase 14 — Deployment

```
PHASE 14 — Deploy (free tier): Supabase → Render → Vercel.

Walk me through, step by step (I'll do the clicking, you prepare the code):
1. Supabase: create the project. Use the pooled connection string as DATABASE_URL
   (with ?pgbouncer=true) and the direct one as DIRECT_URL for migrations. Configure Prisma
   for that. Confirm btree_gist (and pg_trgm if used) can be enabled.
2. Run `prisma migrate deploy` and the seed against production from my machine.
3. Render: Web Service for server/ (root directory, build: npm install && npm run build -w server
   && npx prisma generate, start: node dist/index.js). Env: DATABASE_URL, DIRECT_URL,
   SESSION_SECRET, CLINIC_TZ, NODE_ENV=production. Express must `app.set('trust proxy', 1)` so
   secure cookies work behind Render's proxy.
4. Vercel: project root web/. Env: API_URL=<Render URL>. Confirm the /api rewrite works and
   the login cookie is set on the Vercel domain.
5. Note: Render's free tier sleeps after inactivity (cold start of ~1 min). Add a line about it
   for SUBMISSION.md.
6. A smoke-test checklist for the live URL with each demo role.
Commit any config changes: "chore(deploy): production config for Render + Vercel + Supabase".
Stop and report.
```

### Phase 15 — Docs support (you write, the agent assists)

```
PHASE 15 — Help me write docs. DO NOT write the final files.

Give me BULLET-POINT raw material (not prose) for:
- architecture.md: the pieces (Next.js on Vercel, Express on Render, Postgres on Supabase,
  shared package), how they talk (browser → Vercel → rewrite → Express → Prisma → Postgres),
  and the full request path for "front desk confirms an appointment" (button click → TanStack
  mutation → /api rewrite → auth middleware → zod → service → policy → state machine →
  transaction with conditional UPDATE + event insert → JSON → query invalidation → UI refresh).
  Also list what we chose not to build.
- schema.md: every table with columns/types, 1:N vs M:N relationships, DB-enforced vs
  app-enforced constraints, any denormalisation (e.g. duration_minutes stored alongside ends_at,
  snapshot text in NOTE_ADDED events), and what breaks first at 100x (search without trigram,
  offset pagination, dashboard aggregates, bulk generation transaction size, Render cold starts).
- A list of every decision we made during this build, with the alternative we rejected, taken from the git log.
I will rewrite these in my own words.
```

---

## Reusable prompt templates

**When something is wrong** (log these in `ai-prompts.md` too, the brief wants them):

```
The last change is wrong: <what you observed, steps to reproduce, error text>.
Don't rewrite unrelated code. Explain the root cause first, then fix it with a minimal change,
add a test that would have caught it, and commit as "fix: <...>". Stop and report.
```

**When you want to understand code before the interview:**

```
Explain <file/function> to me as if I'll be questioned on it in an interview: what it does,
why it's written this way, what alternative was possible, and what edge cases it handles.
Don't change any code.
```

---

## PART C — Your own checklist (don't delegate this)

- [ ] **Before Phase 0:** write a first rough `docs/plan.md` yourself (sessions, order, estimates)
      and commit it. Update it with actuals at the end. Estimate vs actual is assessed.
- [ ] After each phase: read the diff, run both apps (`npm run dev`), click through the feature,
      *then* send the next phase.
- [ ] After each phase: paste the prompt into `docs/ai-prompts.md` with what you got and what
      you corrected. Commit the docs alongside the code, not all at the end.
- [ ] After each phase: add any real decision to `docs/decisions.md`. You need ≥5, and **one must
      be genuinely reversed**. Don't invent one. Good candidates that come up naturally: same-origin
      rewrite vs CORS + cross-site cookies, slot/appointment as one table vs two, note-edit events,
      dismissal-inside-final-hour behaviour, and the seed wipe strategy versus the append-only trigger.
- [ ] Spread work across multiple days (~2h/day). Commit timestamps are part of what they read.
- [ ] Be able to explain without notes: why Express + Next.js are split and how the cookie still works,
      the exclusion constraint, the append-only trigger, the state machine, the alert visibility rule,
      how provider scoping is enforced server-side, and how bulk generation reports skips.
- [ ] Fill in `SUBMISSION.md` completely: links, demo credentials per role, stack table with
      *why*, honest goal checklist, the Render cold-start note, time spent, and closing answers.
- [ ] Verify the live URL in a private browser window with each demo account before submitting.

### Goal → phase map

| Goal | Phase(s) |
|------|----------|
| 1 Accounts & roles | 2, 3, 13 |
| 2 Slots | 1, 4 |
| 3 Visit notes | 6 |
| 4 Status workflow | 5 |
| 5 Care team | 7 |
| 6 Search/filter/paginate | 8 |
| 7 Bulk generation + CSV | 9 |
| 8 Dashboard | 10 |
| 9 Immutable history | 1, 6 |
| 10 Unconfirmed alerts | 11 |
