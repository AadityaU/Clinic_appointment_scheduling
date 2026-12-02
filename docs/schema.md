# Schema

Defined in `server/prisma/schema.prisma` and migrations `0001_init` and `0002_constraints_and_triggers`.

## Tables

- **`users`**: `id` (uuid PK), `email` (text unique), `password_hash` (text), `name` (text), `role` (`Role` enum: `FRONT_DESK | PROVIDER`), `created_at` (timestamptz).
- **`providers`**: `id` (uuid PK), `user_id` (uuid unique nullable FK → `users.id`), `display_name` (text), `specialty` (text), `active` (boolean).
- **`patients`**: `id` (uuid PK), `full_name` (text), `phone` (text), `email` (text nullable), `created_at` (timestamptz).
- **`appointments`**: `id` (uuid PK), `provider_id` (uuid FK → `providers.id`), `patient_id` (uuid nullable FK → `patients.id`), `starts_at` (timestamptz), `ends_at` (timestamptz), `duration_minutes` (int), `status` (`AppointmentStatus` enum, default `OPEN`), `cancel_reason` (text nullable), `archived_at` (timestamptz nullable), `created_by` (uuid FK → `users.id`), `created_at` (timestamptz), `updated_at` (timestamptz).
- **`appointment_supporting_providers`**: `appointment_id` (uuid FK → `appointments.id`), `provider_id` (uuid FK → `providers.id`), `added_by` (uuid FK → `users.id`), `added_at` (timestamptz). Composite PK `(appointment_id, provider_id)`. *(API routes not built yet.)*
- **`visit_notes`**: `id` (uuid PK), `appointment_id` (uuid FK → `appointments.id`), `author_user_id` (uuid FK → `users.id`), `body` (text), `created_at` (timestamptz), `updated_at` (timestamptz).
- **`appointment_events`**: `id` (uuid PK), `appointment_id` (uuid FK → `appointments.id`), `actor_user_id` (uuid FK → `users.id`), `type` (`AppointmentEventType` enum), `from_status` (`AppointmentStatus` nullable), `to_status` (`AppointmentStatus` nullable), `payload` (jsonb nullable), `created_at` (timestamptz).
- **`alert_dismissals`**: `id` (uuid PK), `appointment_id` (uuid FK → `appointments.id`), `dismissed_by` (uuid FK → `users.id`), `dismissed_at` (timestamptz). *(API routes not built yet.)*

## Relationships
- **1:1**: `users` ↔ `providers` (`providers.user_id` unique).
- **1:N**: `providers` → `appointments` (scheduling provider); `patients` → `appointments`; `appointments` → `visit_notes`; `appointments` → `appointment_events`; `appointments` → `alert_dismissals`.
- **M:N**: `appointments` ↔ `providers` via `appointment_supporting_providers`.

## Constraints: DB vs application
- **DB-enforced (`0002_constraints_and_triggers`):**
  - `appointments_no_overlap_excl` (`EXCLUDE USING gist` with `btree_gist`): prevents overlapping active, non-cancelled slots per provider.
  - `CHECK (ends_at > starts_at)`, `CHECK (status = 'OPEN' OR patient_id IS NOT NULL)`, `CHECK (status <> 'CANCELLED' OR cancel_reason IS NOT NULL)`.
  - `appointment_events_immutable` (`BEFORE UPDATE OR DELETE` trigger): raises an exception on mutation so the log is append-only.
  - Indexes: `appointments(provider_id, starts_at)`, `appointments(status, starts_at)`, `appointment_events(appointment_id, created_at)`, and `patients_full_name_trgm_idx` (`gin_trgm_ops`).
- **App-enforced:** Role permissions (`policy.ts`), status transition rules and `now >= starts_at` check (`appointmentStateMachine.ts`), and rejecting the scheduling provider as a supporting provider (Phase 7, not built yet).

## Denormalisation & 100x scaling
- **Denormalised:** `appointments.duration_minutes` is stored alongside `starts_at` and `ends_at` to avoid recalculating durations on read; `NOTE_ADDED` events snapshot `authorName`, `writtenAt`, and `text` in `payload` so the timeline stays immutable even if a note is later edited.
- **At 100x data:** Offset pagination and unpartitioned `appointment_events` queries will slow down first, and `btree_gist` index maintenance on `appointments` will grow with active rows.
