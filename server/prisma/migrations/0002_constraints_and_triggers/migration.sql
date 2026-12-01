-- Extensions required for exclusion constraint and trigram patient search
CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Appointment integrity CHECK constraints
ALTER TABLE "appointments"
  ADD CONSTRAINT "appointments_ends_after_starts"
  CHECK (ends_at > starts_at);

ALTER TABLE "appointments"
  ADD CONSTRAINT "appointments_patient_required_unless_open"
  CHECK (status = 'OPEN' OR patient_id IS NOT NULL);

ALTER TABLE "appointments"
  ADD CONSTRAINT "appointments_cancel_reason_required"
  CHECK (status <> 'CANCELLED' OR cancel_reason IS NOT NULL);

-- Prevent double-booking for the same provider across active, non-cancelled appointments
ALTER TABLE "appointments"
  ADD CONSTRAINT "appointments_no_overlap_excl"
  EXCLUDE USING gist (
    provider_id WITH =,
    tstzrange(starts_at, ends_at) WITH &&
  )
  WHERE (archived_at IS NULL AND status <> 'CANCELLED');

-- Enforce append-only history on appointment_events
CREATE OR REPLACE FUNCTION prevent_appointment_event_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'appointment_events is append-only; % is not permitted', TG_OP;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER appointment_events_immutable
BEFORE UPDATE OR DELETE ON "appointment_events"
FOR EACH ROW
EXECUTE FUNCTION prevent_appointment_event_mutation();

-- Trigram index for case-insensitive patient name search
CREATE INDEX "patients_full_name_trgm_idx"
  ON "patients" USING gin ("full_name" gin_trgm_ops);
