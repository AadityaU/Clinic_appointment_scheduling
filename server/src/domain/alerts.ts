import { AppointmentStatus } from "@clinic/shared";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

export interface AlertAppointment {
  status: AppointmentStatus;
  archivedAt: Date | null;
  startsAt: Date;
}

export interface AlertDismissalRecord {
  dismissedAt: Date;
}

// Goal 10: REQUESTED, non-archived appointments starting within (now, now + 24h].
// A dismissal hides the alert until the final hour before start; a dismissal made
// inside the final hour keeps it dismissed.
export function isAlertVisible(
  appt: AlertAppointment,
  dismissals: readonly AlertDismissalRecord[],
  now: Date
): boolean {
  if (appt.status !== AppointmentStatus.REQUESTED) return false;
  if (appt.archivedAt !== null) return false;

  const nowMs = now.getTime();
  const startsAtMs = appt.startsAt.getTime();

  if (startsAtMs <= nowMs || startsAtMs > nowMs + DAY_MS) {
    return false;
  }

  if (dismissals.length === 0) {
    return true;
  }

  const finalHourStartMs = startsAtMs - HOUR_MS;
  const latestDismissedAtMs = Math.max(
    ...dismissals.map((d) => d.dismissedAt.getTime())
  );

  return nowMs >= finalHourStartMs && latestDismissedAtMs < finalHourStartMs;
}
