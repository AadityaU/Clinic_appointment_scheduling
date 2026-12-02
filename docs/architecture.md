# Architecture

## Moving pieces
- **Browser (`web/`, Next.js App Router):** Client components using TanStack Query (`web/src/lib/api.ts`) and Server Components (`(app)/layout.tsx`) that forward cookies to the API. No DB access or business logic.
- **API proxy (`web/next.config.ts` & `web/src/middleware.ts`):** Rewrites `/api/*` to `API_URL` (`http://localhost:4000`) so `clinic_session` stays a first-party cookie. `middleware.ts` redirects unauthenticated requests without `clinic_session` to `/login`.
- **API server (`server/`, Express + TypeScript):** Routes (`server/src/routes/*`) parse requests with `zod`, authenticate via `requireAuth`, call services (`server/src/services/*`), and map errors in `errorHandler` (`server/src/middleware/errors.ts`).
- **Domain layer (`server/src/domain/`):** Pure functions for permissions (`policy.ts`) and status transitions (`appointmentStateMachine.ts`), plus `CLINIC_TZ` conversion (`server/src/lib/clinicTime.ts`).
- **Shared package (`shared/`, `@clinic/shared`):** Exports `Role`, `AppointmentStatus`, `zod` request schemas, and response types consumed by both `server` and `web`.
- **Database (PostgreSQL + Prisma):** `server/src/db.ts` exports a singleton `PrismaClient`. Migrations enforce `btree_gist` exclusion, `CHECK` constraints, and the `appointment_events` append-only trigger.

## Representative request path: Front desk confirms an appointment
1. User clicks **Confirm** on `/appointments/[id]` (`web/src/app/(app)/appointments/[id]/page.tsx`).
2. TanStack Query calls `apiFetch("/api/appointments/:id/transition", { method: "POST", body: { to: "CONFIRMED" } })`.
3. Next.js rewrites `/api/appointments/:id/transition` to Express (`server/`).
4. `requireAuth` (`server/src/middleware/auth.ts`) verifies the `clinic_session` JWT (`jose`) and attaches `req.user`.
5. `appointmentsRouter` (`server/src/routes/appointments.ts`) parses the body with `transitionAppointmentSchema` and calls `transitionAppointment(req.user!, id, to, reason, new Date())`.
6. `transitionAppointment` (`server/src/services/appointments.ts`) opens `prisma.$transaction`, checks `canTransition` (`policy.ts`) and `assertTransition` (`appointmentStateMachine.ts`), runs conditional `updateMany` (`where: { id, status }`), and inserts a `STATUS_CHANGED` row into `appointment_events`.
7. Express returns `200` with the updated `AppointmentDetailResponse` (including refreshed `allowedActions`); TanStack Query updates the appointment cache and invalidates `["schedule"]`.

## What is not built yet
- Visit notes and timeline UI/routes (Phase 6)
- Supporting providers / care team UI/routes (Phase 7)
- Server-side appointment search, filtering, sorting, and pagination (Phase 8)
- Bulk slot generation and CSV export (Phase 9)
- Dashboard analytics and 8-week no-show chart (Phase 10)
- Unconfirmed appointment alerts (Phase 11)
- Realistic demo seed and production deployment (Phases 12–14)

## What I chose not to build
- Third-party auth providers (using local `bcryptjs` + signed `httpOnly` JWT cookies).
- Background cron jobs for alerts (alerts will be computed on read in Phase 11).
