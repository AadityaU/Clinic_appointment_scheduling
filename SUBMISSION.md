# Submission

Fill this in and commit it. This is the first file we open.

## Links

- **GitHub repository:** https://github.com/AadityaU/Clinic_appointment_scheduling
- **Live application:** https://clinic-appointment-scheduling-zeta.vercel.app/

## Notes for the reviewer

- **Cold start:** The Express API is hosted on Render's free tier, which sleeps after 15 minutes of inactivity. The first request after an idle period can take up to a minute to wake up.
- **Timezone:** All clinic schedules, alerts, and dashboard boundaries use `CLINIC_TZ=Asia/Kolkata`.

## Demo credentials

Seeded in `server/prisma/seed.ts` (default password: `Demo@1234`):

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
| Frontend | Next.js (App Router), TypeScript, Tailwind CSS, TanStack Query, Recharts | Server-side auth check in layout + `/api/*` rewrite for first-party cookies |
| Backend | Node.js, Express, TypeScript, Zod, Jose, Bcryptjs, Vitest | Clear separation of routes, services, and pure domain rules |
| Database | PostgreSQL (Neon) + Prisma ORM + raw SQL migrations | `btree_gist` exclusion constraint and append-only trigger live in Postgres |
| Hosting | Neon (PostgreSQL) + Render (Express API) + Vercel (Next.js) | Free-tier hosting with same-origin cookie proxy via Vercel rewrites |

## Goal checklist

Mark each honestly. Partial is fine — say what is partial.

| # | Goal | Status | Notes |
|---|------|--------|-------|
| 1 | Accounts and roles | Done | Email/password auth, signed `httpOnly` cookie, `policy.ts` enforced on server (`policy.test.ts` + `providerPermissions.test.ts`) |
| 2 | Appointment slots | Done | Slot CRUD (`OPEN` only), archive/restore, reassign, request, `/schedule` view, `23P01` exclusion constraint |
| 3 | Visit notes | Done | Care-team providers add notes (`POST /api/appointments/:id/notes`), author-only edit (`PATCH /api/notes/:id`), oldest-first |
| 4 | Appointment status | Done | `appointmentStateMachine.ts` (56 tests), `NO_SHOW` after start time, required cancel reason, optimistic concurrency, `/appointments/[id]` |
| 5 | Care team | Done | Add/remove supporting providers (`422` for scheduling provider), unified `GET /api/me/appointments` with `myRole`, `/my-appointments` |
| 6 | Finding appointments | Done | Server-side search (`q`), provider/status/date filters, whitelisted sort, offset pagination, URL-driven `/appointments` UI |
| 7 | Bulk availability generation | Done | `expandPattern()` (DST-safe, 1000-slot cap), `POST /api/slots/bulk` with skip report, `GET /api/schedule/export` CSV, `/schedule/bulk` |
| 8 | A dashboard | Done | `GET /api/dashboard` SQL aggregates (`CLINIC_TZ` Monday weeks), 4 stat tiles, provider/status breakdowns, Recharts 8-week chart |
| 9 | History you cannot rewrite | Done | `appointment_events` append-only trigger, `GET /api/appointments/:id/timeline` in `CLINIC_TZ`; note edits leave `NOTE_ADDED` untouched |
| 10 | Unconfirmed alerts | Done | Computed on read (`isAlertVisible` + SQL `HAVING`), final-hour reappearance, `FRONT_DESK` only, `/alerts` UI & 60s nav badge |

## How much time did you actually spend?

I spent 2 days working about 3 to 4 hours per day with breaks in between (roughly 7 hours total). Splitting the work into small phases kept each session focused on one slice at a time.

## What would you do next, with another 12 hours?

I would polish the UI to make it more visually appealing (better spacing, mobile layout, and inline status/toast feedback) and work on the stretch ideas from the brief, starting with automated pre-appointment reminders and a printable front-desk day sheet.

## What are you least happy with in this codebase, and why?

Feature loading times can feel sluggish, partly because the Express API is on Render's free tier (cold starts plus extra Vercel → Render → Neon network hops) and partly because some pages make multiple sequential queries instead of preloading or batching them. With more time, I would optimize those queries and add loading skeletons so navigation feels snappier.
