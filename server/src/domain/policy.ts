import { AppointmentStatus, Role, type AuthUser } from "@clinic/shared";
import { ForbiddenError } from "../middleware/errors";

export interface PolicyAppointment {
  providerId: string;
}

export interface PolicyNote {
  authorUserId: string;
}

const FRONT_DESK_TRANSITIONS = new Set<AppointmentStatus>([
  AppointmentStatus.CONFIRMED,
  AppointmentStatus.CANCELLED,
]);

const SCHEDULING_PROVIDER_TRANSITIONS = new Set<AppointmentStatus>([
  AppointmentStatus.CHECKED_IN,
  AppointmentStatus.COMPLETED,
  AppointmentStatus.NO_SHOW,
  AppointmentStatus.CANCELLED,
]);

function isSchedulingProvider(actor: AuthUser, appt: PolicyAppointment): boolean {
  return (
    actor.role === Role.PROVIDER &&
    actor.providerId !== null &&
    actor.providerId === appt.providerId
  );
}

function isSupportingProvider(actor: AuthUser, supportingIds: readonly string[]): boolean {
  return (
    actor.role === Role.PROVIDER &&
    actor.providerId !== null &&
    supportingIds.includes(actor.providerId)
  );
}

// Goal 1: Front desk can manage any provider's slots; providers only their own.
export function canCreateSlotFor(actor: AuthUser, providerId: string): boolean {
  if (actor.role === Role.FRONT_DESK) return true;
  return actor.role === Role.PROVIDER && actor.providerId !== null && actor.providerId === providerId;
}

export function canEditSlot(actor: AuthUser, appt: PolicyAppointment): boolean {
  return canCreateSlotFor(actor, appt.providerId);
}

export function canArchiveSlot(actor: AuthUser, appt: PolicyAppointment): boolean {
  return canCreateSlotFor(actor, appt.providerId);
}

// Goal 1 & 5: Front desk sees all; providers see appointments where they schedule or support.
export function canViewAppointment(
  actor: AuthUser,
  appt: PolicyAppointment,
  supportingIds: readonly string[]
): boolean {
  if (actor.role === Role.FRONT_DESK) return true;
  return isSchedulingProvider(actor, appt) || isSupportingProvider(actor, supportingIds);
}

// Goal 1 & 4: Front desk confirms/cancels any; scheduling provider checks in, completes, marks no-show, or cancels own.
export function canTransition(
  actor: AuthUser,
  appt: PolicyAppointment,
  toStatus: AppointmentStatus
): boolean {
  if (actor.role === Role.FRONT_DESK) {
    return FRONT_DESK_TRANSITIONS.has(toStatus);
  }
  if (isSchedulingProvider(actor, appt)) {
    return SCHEDULING_PROVIDER_TRANSITIONS.has(toStatus);
  }
  return false;
}

// Goal 1: Only front desk can reassign appointments between providers.
export function canReassign(actor: AuthUser): boolean {
  return actor.role === Role.FRONT_DESK;
}

// Goal 5: Front desk or the scheduling provider can add/remove supporting providers.
export function canManageCareTeam(actor: AuthUser, appt: PolicyAppointment): boolean {
  if (actor.role === Role.FRONT_DESK) return true;
  return isSchedulingProvider(actor, appt);
}

// Goal 3 & 5: Only providers on the care team (scheduling or supporting) can write visit notes.
export function canWriteNote(
  actor: AuthUser,
  appt: PolicyAppointment,
  supportingIds: readonly string[] = []
): boolean {
  return isSchedulingProvider(actor, appt) || isSupportingProvider(actor, supportingIds);
}

// Goal 3: Only the note's original author can edit it.
export function canEditNote(actor: AuthUser, note: PolicyNote): boolean {
  return note.authorUserId === actor.id;
}

export function assertPolicy(allowed: boolean, message: string): void {
  if (!allowed) {
    throw new ForbiddenError(message);
  }
}
