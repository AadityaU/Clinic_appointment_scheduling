# Submission

Fill this in and commit it. This is the first file we open.

## Links

- **GitHub repository:** https://github.com/AadityaU/Clinic_appointment_scheduling
- **Live application:** *(not deployed yet — Phase 14)*

## Notes for the reviewer

- **Cold start:** The Express API is hosted on Render's free tier, which sleeps after 15 minutes of inactivity. The first request after an idle period can take ~45–60 seconds to wake up.
- **Timezone:** All clinic schedules and dashboard boundaries use `CLINIC_TZ=Asia/Kolkata`.

## Demo credentials

Seeded in `server/prisma/seed.ts` (default password from `SEED_PASSWORD`, `Demo@1234` locally):

| Role | Email | Password |
|------|-------|----------|
| Front Desk | `priya@clinic.local` | `Demo@1234` |
| Front Desk | `arjun@clinic.local` | `Demo@1234` |
| Provider | `dr.rao@clinic.local` | `Demo@1234` |
| Provider | `dr.mehta@clinic.local` | `Demo@1234` |
| Provider | `dr.kapoor@clinic.local` | `Demo@1234` |
| Provider | `dr.iyer@clinic.local` | `Demo@1234` |

## Stack

| Layer | What you used | Why |
|-------|---------------|-----|
| Frontend | Next.js (App Router), TypeScript, Tailwind CSS, TanStack Query | Server-side auth check in layout + `/api/*` rewrite for first-party cookies |
| Backend | Node.js, Express, TypeScript, Zod, Jose, Bcryptjs, Vitest | Clear separation of routes, services, and pure domain rules |
| Database | PostgreSQL + Prisma ORM + raw SQL migrations | `btree_gist` exclusion constraint and append-only trigger live in Postgres |
| Hosting | *(not deployed yet)* | Planned: Supabase + Render + Vercel |

## Goal checklist

Mark each honestly. Partial is fine — say what is partial.

| # | Goal | Status | Notes |
|---|------|--------|-------|
| 1 | Accounts and roles | Done | Email/password auth, signed cookie, `policy.ts` enforced on server + `policy.test.ts` |
| 2 | Appointment slots | Done | Slot CRUD, archive/restore, reassign, request, `/schedule` view, overlap `23P01` handling |
| 3 | Visit notes | Done | Care-team providers add notes (`POST /api/appointments/:id/notes`), authors edit (`PATCH /api/notes/:id`), shown oldest-first |
| 4 | Appointment status | Done | `appointmentStateMachine.ts` (56 tests), optimistic concurrency, `/appointments/[id]` UI |
| 5 | Care team | Done | Add/remove supporting providers (`SUPPORT_ADDED`/`SUPPORT_REMOVED`), unified `GET /api/me/appointments` with `myRole`, `/my-appointments` UI |
| 6 | Finding appointments | Done | Server-side search (`q`), provider/status/date filters, whitelisted sort, offset pagination, URL-driven `/appointments` UI |
| 7 | Bulk availability generation | Done | `expandPattern()` (DST-safe, 1000-slot cap), `POST /api/slots/bulk` with skip report, `GET /api/schedule/export` CSV, `/schedule/bulk` UI |
| 8 | A dashboard | Done | `GET /api/dashboard` SQL aggregates (`CLINIC_TZ` Monday weeks), 4 stat tiles, provider/status breakdowns, Recharts 8-week no-show chart |
| 9 | History you cannot rewrite | Done | `appointment_events` append-only trigger, `GET /api/appointments/:id/timeline`, timeline UI in `CLINIC_TZ` |
| 10 | Unconfirmed alerts | Done | Computed on read (`isAlertVisible` + SQL `HAVING`), final-hour reappearance, `FRONT_DESK` only, `/alerts` UI & 60s nav badge |

## How much time did you actually spend?

*(To be filled at the end.)*

## What would you do next, with another 12 hours?

*(To be filled at the end.)*

## What are you least happy with in this codebase, and why?

*(To be filled at the end.)*
