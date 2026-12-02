# Architecture

## Moving pieces and where each runs
- **Frontend (`web/`, Next.js App Router on Vercel):** Renders the UI with Tailwind CSS, TanStack Query (`web/src/lib/api.ts`), and Recharts. It holds no database credentials and no business logic. Server layout `web/src/app/(app)/layout.tsx` forwards incoming cookies to `GET /api/auth/me` to verify the user before rendering.
- **Same-origin API proxy (`web/next.config.ts` & `web/src/middleware.ts` on Vercel):** Next.js rewrites `/api/:path*` to `API_URL` (the Render Express URL) so the `clinic_session` cookie stays first-party on the Vercel origin. `middleware.ts` redirects requests without `clinic_session` to `/login`.
- **API server (`server/`, Express + TypeScript on Render):** Runs behind Render's proxy (`app.set("trust proxy", 1)`). Routes (`server/src/routes/*`) validate input with `zod`, authenticate via `requireAuth`, call services (`server/src/services/*`), and map errors in `errorHandler` (`server/src/middleware/errors.ts`).
- **Domain layer (`server/src/domain/`):** Pure functions for role permissions (`policy.ts`), status transitions (`appointmentStateMachine.ts`), recurring slot expansion (`expandPattern.ts`), and alert visibility (`alerts.ts`), plus `CLINIC_TZ` conversion (`server/src/lib/clinicTime.ts`).
- **Shared package (`shared/`, `@clinic/shared`):** Compiled TypeScript package exporting `Role`, `AppointmentStatus`, `zod` schemas, and response types consumed by both `server` and `web`.
- **Database (Neon PostgreSQL + Prisma ORM):** `server/src/db.ts` exports a singleton `PrismaClient` using a pooled `DATABASE_URL` at runtime and `DIRECT_URL` for migrations (`0001_init` and `0002_constraints_and_triggers`).

## How they talk to each other
`Browser → Vercel (Next.js /api/* rewrite) → Render (Express + Prisma) → Neon PostgreSQL`

## End-to-end request path: Front desk confirms an appointment
1. User clicks **Confirm** on `/appointments/[id]` (`web/src/app/(app)/appointments/[id]/page.tsx`).
2. TanStack Query calls `apiFetch("/api/appointments/:id/transition", { method: "POST", body: { to: "CONFIRMED" } })`.
3. Vercel rewrites `/api/appointments/:id/transition` to the Express server on Render.
4. `requireAuth` (`server/src/middleware/auth.ts`) verifies the `clinic_session` JWT (`jose`), loads the user, and attaches `req.user`.
5. `appointmentsRouter` (`server/src/routes/appointments.ts`) parses the body with `transitionAppointmentSchema` and calls `transitionAppointment(req.user!, id, to, reason, new Date())`.
6. `transitionAppointment` (`server/src/services/appointments.ts`) opens `prisma.$transaction`, checks `canTransition` (`policy.ts`) and `assertTransition` (`appointmentStateMachine.ts`), runs a conditional `updateMany` (`where: { id, status: "REQUESTED" }`), and inserts a `STATUS_CHANGED` row into `appointment_events`.
7. Express returns `200` with the updated `AppointmentDetailResponse` (including refreshed `allowedActions`); TanStack Query updates the appointment cache and invalidates `["schedule"]` and `["appointment-timeline", id]`.

## What I decided not to build
- **Third-party auth providers:** Kept local email/password (`bcryptjs`) + signed `httpOnly` JWT cookies so there are no external auth dependencies.
- **Background cron jobs for alerts:** Unconfirmed alerts are computed on read via one SQL query + `alert_dismissals`, avoiding worker processes or stale alert state.
- **Stretch features:** Skipped automated SMS/email reminders, recurring patient appointments, self-service booking, waitlists, room assignment, and billing notes to keep all 10 core goals solid.
