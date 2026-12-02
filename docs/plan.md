# Plan

I split the work into small, verifiable phases from `docs/ANTIGRAVITY_STARTER.md`, building the database and domain rules first and layering the UI on top.

## Build order and progress

| Phase | Scope | Commit date | Estimate | Actual | Status |
|---|---|---|---|---|---|
| Phase 0 | Monorepo scaffold (`shared`, `server`, `web`), `/api/health` proxy | 2026-12-02 | *(to fill)* | *(to fill)* | Done |
| Phase 1 | Prisma schema, exclusion constraint, append-only event trigger | 2026-12-02 | *(to fill)* | *(to fill)* | Done (DB integration test pending `DATABASE_URL`) |
| Phase 2 | Email/password auth, `httpOnly` cookie, `/login`, guard, `AppShell` | 2026-12-02 | *(to fill)* | *(to fill)* | Done |
| Phase 3 | Pure permission policy (`server/src/domain/policy.ts`) + tests | 2026-12-02 | *(to fill)* | *(to fill)* | Done |
| Phase 4 | Slot CRUD, archive/restore, reassign, request, `/schedule` UI | 2026-12-02 | *(to fill)* | *(to fill)* | Done |
| Phase 5 | State machine (`appointmentStateMachine.ts`), transitions, `/appointments/[id]` | 2026-12-02 | *(to fill)* | *(to fill)* | Done |
| Phase 6 | Visit notes + immutable timeline UI | — | *(to fill)* | — | Not started |
| Phase 7 | Care team (supporting providers) + unified provider list | — | *(to fill)* | — | Not started |
| Phase 8 | Server-side search, filters, sort, pagination | — | *(to fill)* | — | Not started |
| Phase 9 | Bulk slot generation + CSV export | — | *(to fill)* | — | Not started |
| Phase 10 | Dashboard metrics + 8-week no-show chart | — | *(to fill)* | — | Not started |
| Phase 11 | Unconfirmed alerts + final-hour reappearance | — | *(to fill)* | — | Not started |
| Phase 12 | Realistic demo seed relative to `now` | — | *(to fill)* | — | Not started |
| Phase 13 | Hardening pass + 403 matrix tests | — | *(to fill)* | — | Not started |
| Phase 14 | Deployment (Supabase, Render, Vercel) | — | *(to fill)* | — | Not started |

## Why this order
- **Schema and policy before UI:** Getting double-booking exclusion, append-only events, and role checks right in `server/` first avoids retrofitting permissions onto UI endpoints later.
- **Deferred:** Visit notes, care team, search/pagination, bulk generation, CSV export, dashboard, and unconfirmed alerts are queued for Phases 6–11.
