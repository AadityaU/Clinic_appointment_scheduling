import { AppointmentStatus } from "@clinic/shared";
import { formatClinicTime } from "../lib/clinicTime";
import { InvalidTransitionError } from "../middleware/errors";

export interface TransitionContext {
  now: Date;
  startsAt: Date;
  cancelReason?: string | null;
}

const STATUS_LABEL: Record<AppointmentStatus, string> = {
  [AppointmentStatus.OPEN]: "Open",
  [AppointmentStatus.REQUESTED]: "Requested",
  [AppointmentStatus.CONFIRMED]: "Confirmed",
  [AppointmentStatus.CHECKED_IN]: "Checked In",
  [AppointmentStatus.COMPLETED]: "Completed",
  [AppointmentStatus.NO_SHOW]: "No Show",
  [AppointmentStatus.CANCELLED]: "Cancelled",
};

const SIMPLE_ALLOWED_TRANSITIONS: Partial<
  Record<AppointmentStatus, readonly AppointmentStatus[]>
> = {
  [AppointmentStatus.OPEN]: [AppointmentStatus.REQUESTED],
  [AppointmentStatus.REQUESTED]: [AppointmentStatus.CONFIRMED],
  [AppointmentStatus.CONFIRMED]: [AppointmentStatus.CHECKED_IN],
  [AppointmentStatus.CHECKED_IN]: [AppointmentStatus.COMPLETED],
};

// Rule 4: Enforce the appointment status state machine with explicit reasons on illegal moves.
export function assertTransition(
  from: AppointmentStatus,
  to: AppointmentStatus,
  ctx: TransitionContext
): void {
  if (from === to) {
    throw new InvalidTransitionError(
      `Appointment is already ${STATUS_LABEL[from]}`
    );
  }

  if (to === AppointmentStatus.CANCELLED) {
    if (from === AppointmentStatus.CHECKED_IN) {
      throw new InvalidTransitionError(
        "Cannot cancel: the patient has already checked in"
      );
    }
    if (
      from !== AppointmentStatus.REQUESTED &&
      from !== AppointmentStatus.CONFIRMED
    ) {
      throw new InvalidTransitionError(
        `Cannot cancel an appointment in ${STATUS_LABEL[from]} status`
      );
    }
    if (!ctx.cancelReason || ctx.cancelReason.trim().length === 0) {
      throw new InvalidTransitionError(
        "Cancellation requires a non-empty reason"
      );
    }
    return;
  }

  if (to === AppointmentStatus.NO_SHOW) {
    if (from !== AppointmentStatus.CONFIRMED) {
      throw new InvalidTransitionError(
        `Cannot mark No Show from ${STATUS_LABEL[from]}: the appointment must be Confirmed first`
      );
    }
    // Rule 4: No Show only from Confirmed and only after scheduled start time.
    if (ctx.now.getTime() < ctx.startsAt.getTime()) {
      throw new InvalidTransitionError(
        `Cannot mark No Show: the appointment starts at ${formatClinicTime(
          ctx.startsAt
        )} and it is only ${formatClinicTime(ctx.now)}`
      );
    }
    return;
  }

  const allowed = SIMPLE_ALLOWED_TRANSITIONS[from] ?? [];
  if (allowed.includes(to)) {
    return;
  }

  if (
    from === AppointmentStatus.REQUESTED &&
    to === AppointmentStatus.COMPLETED
  ) {
    throw new InvalidTransitionError(
      "Cannot move from Requested to Completed: it must be Confirmed and Checked In first"
    );
  }

  throw new InvalidTransitionError(
    `Cannot move from ${STATUS_LABEL[from]} to ${STATUS_LABEL[to]}`
  );
}

export function allowedNextStatuses(
  appt: { status: AppointmentStatus; startsAt: Date },
  now: Date
): AppointmentStatus[] {
  const candidates: AppointmentStatus[] = [];

  for (const to of Object.values(AppointmentStatus)) {
    if (to === AppointmentStatus.OPEN || to === AppointmentStatus.REQUESTED) {
      continue;
    }
    try {
      assertTransition(appt.status, to, {
        now,
        startsAt: appt.startsAt,
        cancelReason: to === AppointmentStatus.CANCELLED ? "check" : undefined,
      });
      candidates.push(to);
    } catch {
      // Not valid from current status/time
    }
  }

  return candidates;
}
