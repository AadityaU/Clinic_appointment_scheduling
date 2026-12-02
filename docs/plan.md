# Plan

## How I split the work
I built the project over two days in focused 3–4 hour blocks with breaks in between (~7 hours total), following the phase order in `server/` first and layering `web/` on top.

## Build order and why
1. **Scaffold & Schema (Phases 0–1):** Set up the npm workspace monorepo (`shared`, `server`, `web`) and locked in the database schema, `btree_gist` exclusion constraint, and `appointment_events` append-only trigger before writing any routes.
2. **Auth & Permissions (Phases 2–3):** Built cookie-based auth and pure role/ownership policy functions (`policy.ts`) early so every later endpoint enforced server-side authorization from day one.
3. **Core Scheduling & Workflow (Phases 4–7):** Built slot CRUD/schedule, the status state machine (`appointmentStateMachine.ts`), visit notes + timeline, and care-team management.
4. **Search, Bulk, Dashboard & Alerts (Phases 8–11):** Added server-side search/pagination, recurring bulk slot generation + CSV export, SQL dashboard aggregates + Recharts chart, and on-read unconfirmed alerts.
5. **Demo Seed, Hardening & Deploy (Phases 12–14):** Built a relative-to-`now` seed, ran a 403/validation hardening pass, and deployed to Neon, Render, and Vercel.

## Estimates vs actuals

| Session / Block | Phases | Estimated | Actual | Status |
|---|---|---|---|---|
| Day 1 — Foundation & Core API | Phases 0–5 (scaffold, schema, auth, policy, slots, state machine) | ~4 hrs | ~3.5 hrs | Done |
| Day 2 — Clinical Features, Analytics & Deploy | Phases 6–14 (notes, timeline, care team, search, bulk/CSV, dashboard, alerts, seed, hardening, deploy) | ~4 hrs | ~3.5 hrs | Done |

## What I cut when short on time
- **Stretch ideas:** Left out automated reminders, recurring treatment plans, patient self-service booking, waitlists, room assignment, and billing notes.
- **UI polish:** Kept the Tailwind styling clean and functional rather than spending extra time on custom animations or mobile-first polish.
