import {
  AppointmentStatus,
  Role,
  type AuthUser,
  type CreateSlotInput,
  type PatientOption,
  type ProviderOption,
  type RequestSlotInput,
  type ScheduleResponse,
  type UpdateSlotInput,
} from "@clinic/shared";
import { prisma } from "../db";
import {
  assertPolicy,
  canArchiveSlot,
  canCreateSlotFor,
  canEditSlot,
  canReassign,
} from "../domain/policy";
import {
  clinicDateAndTimeToUtc,
  clinicDayRangeUtc,
  computeSlotEnd,
  formatClinicDate,
  formatClinicTime,
  formatConflictWindow,
  getClinicTz,
} from "../lib/clinicTime";
import {
  ConflictError,
  InvalidTransitionError,
  NotFoundError,
} from "../middleware/errors";

function isExclusionConstraintError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const record = err as { code?: string; meta?: { code?: string }; message?: string };
  if (record.code === "23P01" || record.meta?.code === "23P01") return true;
  if (typeof record.message === "string") {
    return (
      record.message.includes("23P01") ||
      record.message.includes("appointments_no_overlap_excl")
    );
  }
  return false;
}

function conflictMessage(providerName: string, startsAt: Date, endsAt: Date): string {
  return `${providerName} already has a slot overlapping ${formatConflictWindow(startsAt, endsAt)}`;
}

async function assertNoOverlap(
  providerId: string,
  providerName: string,
  startsAt: Date,
  endsAt: Date,
  excludeId?: string
): Promise<void> {
  const existing = await prisma.appointment.findFirst({
    where: {
      providerId,
      archivedAt: null,
      status: { not: AppointmentStatus.CANCELLED },
      startsAt: { lt: endsAt },
      endsAt: { gt: startsAt },
      ...(excludeId ? { id: { not: excludeId } } : {}),
    },
    select: { id: true },
  });

  if (existing) {
    throw new ConflictError(conflictMessage(providerName, startsAt, endsAt));
  }
}

export async function createSlot(actor: AuthUser, input: CreateSlotInput) {
  assertPolicy(
    canCreateSlotFor(actor, input.providerId),
    "Providers can only create slots for themselves"
  );

  const provider = await prisma.provider.findUnique({
    where: { id: input.providerId },
    select: { id: true, displayName: true, active: true },
  });
  if (!provider || !provider.active) {
    throw new NotFoundError("Provider not found");
  }

  const startsAt = clinicDateAndTimeToUtc(input.date, input.startTime);
  const endsAt = computeSlotEnd(startsAt, input.durationMinutes);

  await assertNoOverlap(provider.id, provider.displayName, startsAt, endsAt);

  try {
    return await prisma.$transaction(async (tx) => {
      const created = await tx.appointment.create({
        data: {
          providerId: provider.id,
          startsAt,
          endsAt,
          durationMinutes: input.durationMinutes,
          status: AppointmentStatus.OPEN,
          createdBy: actor.id,
        },
      });

      await tx.appointmentEvent.create({
        data: {
          appointmentId: created.id,
          actorUserId: actor.id,
          type: "CREATED",
          toStatus: AppointmentStatus.OPEN,
          payload: {
            providerId: provider.id,
            startsAt: startsAt.toISOString(),
            endsAt: endsAt.toISOString(),
            durationMinutes: input.durationMinutes,
          },
        },
      });

      return created;
    });
  } catch (err) {
    if (isExclusionConstraintError(err)) {
      throw new ConflictError(conflictMessage(provider.displayName, startsAt, endsAt));
    }
    throw err;
  }
}

export async function editSlot(actor: AuthUser, id: string, input: UpdateSlotInput) {
  const existing = await prisma.appointment.findUnique({
    where: { id },
    include: { provider: { select: { id: true, displayName: true } } },
  });
  if (!existing) {
    throw new NotFoundError("Slot not found");
  }

  assertPolicy(canEditSlot(actor, existing), "You can only edit your own slots");

  if (existing.archivedAt !== null) {
    throw new ConflictError("Archived slots cannot be edited; restore the slot first");
  }

  // Rule 2: Slots are editable only while unbooked (OPEN).
  if (existing.status !== AppointmentStatus.OPEN) {
    throw new ConflictError(
      `Only OPEN slots can be edited; this appointment is already ${existing.status}`
    );
  }

  const targetProviderId = input.providerId ?? existing.providerId;
  if (targetProviderId !== existing.providerId) {
    assertPolicy(
      canCreateSlotFor(actor, targetProviderId),
      "Providers cannot move a slot to another provider"
    );
  }

  const targetProvider =
    targetProviderId === existing.providerId
      ? existing.provider
      : await prisma.provider.findUnique({
          where: { id: targetProviderId },
          select: { id: true, displayName: true },
        });
  if (!targetProvider) {
    throw new NotFoundError("Provider not found");
  }

  const dateStr = input.date ?? formatClinicDate(existing.startsAt);
  const timeStr = input.startTime ?? formatClinicTime(existing.startsAt);
  const durationMinutes = input.durationMinutes ?? existing.durationMinutes;
  const startsAt = clinicDateAndTimeToUtc(dateStr, timeStr);
  const endsAt = computeSlotEnd(startsAt, durationMinutes);

  await assertNoOverlap(targetProvider.id, targetProvider.displayName, startsAt, endsAt, id);

  try {
    return await prisma.$transaction(async (tx) => {
      const updated = await tx.appointment.update({
        where: { id },
        data: {
          providerId: targetProvider.id,
          startsAt,
          endsAt,
          durationMinutes,
        },
      });

      await tx.appointmentEvent.create({
        data: {
          appointmentId: id,
          actorUserId: actor.id,
          type: "SLOT_EDITED",
          payload: {
            providerId: targetProvider.id,
            startsAt: startsAt.toISOString(),
            endsAt: endsAt.toISOString(),
            durationMinutes,
          },
        },
      });

      return updated;
    });
  } catch (err) {
    if (isExclusionConstraintError(err)) {
      throw new ConflictError(
        conflictMessage(targetProvider.displayName, startsAt, endsAt)
      );
    }
    throw err;
  }
}

export async function archiveSlot(actor: AuthUser, id: string) {
  const existing = await prisma.appointment.findUnique({ where: { id } });
  if (!existing) {
    throw new NotFoundError("Slot not found");
  }

  assertPolicy(canArchiveSlot(actor, existing), "You can only archive your own slots");

  if (existing.archivedAt !== null) {
    throw new ConflictError("Slot is already archived");
  }

  return prisma.$transaction(async (tx) => {
    const updated = await tx.appointment.update({
      where: { id },
      data: { archivedAt: new Date() },
    });

    await tx.appointmentEvent.create({
      data: {
        appointmentId: id,
        actorUserId: actor.id,
        type: "ARCHIVED",
      },
    });

    return updated;
  });
}

export async function restoreSlot(actor: AuthUser, id: string) {
  const existing = await prisma.appointment.findUnique({
    where: { id },
    include: { provider: { select: { displayName: true } } },
  });
  if (!existing) {
    throw new NotFoundError("Slot not found");
  }

  assertPolicy(canArchiveSlot(actor, existing), "You can only restore your own slots");

  if (existing.archivedAt === null) {
    throw new ConflictError("Slot is not archived");
  }

  if (existing.status !== AppointmentStatus.CANCELLED) {
    await assertNoOverlap(
      existing.providerId,
      existing.provider.displayName,
      existing.startsAt,
      existing.endsAt,
      id
    );
  }

  try {
    return await prisma.$transaction(async (tx) => {
      const updated = await tx.appointment.update({
        where: { id },
        data: { archivedAt: null },
      });

      await tx.appointmentEvent.create({
        data: {
          appointmentId: id,
          actorUserId: actor.id,
          type: "RESTORED",
        },
      });

      return updated;
    });
  } catch (err) {
    if (isExclusionConstraintError(err)) {
      throw new ConflictError(
        conflictMessage(existing.provider.displayName, existing.startsAt, existing.endsAt)
      );
    }
    throw err;
  }
}

const REASSIGNABLE_STATUSES = new Set<string>([
  AppointmentStatus.OPEN,
  AppointmentStatus.REQUESTED,
  AppointmentStatus.CONFIRMED,
]);

export async function reassignAppointment(
  actor: AuthUser,
  id: string,
  targetProviderId: string
) {
  assertPolicy(canReassign(actor), "Only front-desk staff can reassign appointments");

  const existing = await prisma.appointment.findUnique({ where: { id } });
  if (!existing) {
    throw new NotFoundError("Appointment not found");
  }

  if (!REASSIGNABLE_STATUSES.has(existing.status)) {
    throw new InvalidTransitionError(
      `Cannot reassign an appointment in ${existing.status} status`
    );
  }

  const targetProvider = await prisma.provider.findUnique({
    where: { id: targetProviderId },
    select: { id: true, displayName: true, active: true },
  });
  if (!targetProvider || !targetProvider.active) {
    throw new NotFoundError("Target provider not found");
  }

  if (existing.archivedAt === null) {
    await assertNoOverlap(
      targetProvider.id,
      targetProvider.displayName,
      existing.startsAt,
      existing.endsAt,
      id
    );
  }

  try {
    return await prisma.$transaction(async (tx) => {
      const updated = await tx.appointment.update({
        where: { id },
        data: { providerId: targetProvider.id },
      });

      await tx.appointmentEvent.create({
        data: {
          appointmentId: id,
          actorUserId: actor.id,
          type: "REASSIGNED",
          payload: {
            fromProviderId: existing.providerId,
            toProviderId: targetProvider.id,
          },
        },
      });

      return updated;
    });
  } catch (err) {
    if (isExclusionConstraintError(err)) {
      throw new ConflictError(
        conflictMessage(targetProvider.displayName, existing.startsAt, existing.endsAt)
      );
    }
    throw err;
  }
}

export async function requestSlot(actor: AuthUser, id: string, input: RequestSlotInput) {
  const existing = await prisma.appointment.findUnique({ where: { id } });
  if (!existing) {
    throw new NotFoundError("Slot not found");
  }

  assertPolicy(canEditSlot(actor, existing), "You can only request bookings on your own slots");

  if (existing.archivedAt !== null) {
    throw new ConflictError("Archived slots cannot be requested");
  }

  if (existing.status !== AppointmentStatus.OPEN) {
    throw new ConflictError("Only OPEN slots can be requested");
  }

  return prisma.$transaction(async (tx) => {
    let patientId: string;
    if (input.patientId) {
      const patient = await tx.patient.findUnique({
        where: { id: input.patientId },
        select: { id: true },
      });
      if (!patient) {
        throw new NotFoundError("Patient not found");
      }
      patientId = patient.id;
    } else if (input.patient) {
      const createdPatient = await tx.patient.create({
        data: {
          fullName: input.patient.fullName,
          phone: input.patient.phone,
          email: input.patient.email || null,
        },
      });
      patientId = createdPatient.id;
    } else {
      throw new ConflictError("Patient information is required");
    }

    const updated = await tx.appointment.update({
      where: { id },
      data: {
        patientId,
        status: AppointmentStatus.REQUESTED,
      },
    });

    await tx.appointmentEvent.create({
      data: {
        appointmentId: id,
        actorUserId: actor.id,
        type: "STATUS_CHANGED",
        fromStatus: AppointmentStatus.OPEN,
        toStatus: AppointmentStatus.REQUESTED,
        payload: { patientId },
      },
    });

    return updated;
  });
}

export async function getSchedule(
  actor: AuthUser,
  date: string,
  includeArchived: boolean
): Promise<ScheduleResponse> {
  const { dayStart, dayEnd } = clinicDayRangeUtc(date);

  if (actor.role === Role.PROVIDER && !actor.providerId) {
    return { date, clinicTz: getClinicTz(), providers: [] };
  }

  const providers = await prisma.provider.findMany({
    where: {
      active: true,
      ...(actor.role === Role.PROVIDER && actor.providerId
        ? { id: actor.providerId }
        : {}),
    },
    orderBy: { displayName: "asc" },
    select: {
      id: true,
      displayName: true,
      specialty: true,
      appointments: {
        where: {
          startsAt: { gte: dayStart, lt: dayEnd },
          ...(includeArchived ? {} : { archivedAt: null }),
        },
        orderBy: { startsAt: "asc" },
        select: {
          id: true,
          providerId: true,
          patientId: true,
          startsAt: true,
          endsAt: true,
          durationMinutes: true,
          status: true,
          archivedAt: true,
          patient: { select: { fullName: true } },
        },
      },
    },
  });

  return {
    date,
    clinicTz: getClinicTz(),
    providers: providers.map((p) => ({
      provider: {
        id: p.id,
        displayName: p.displayName,
        specialty: p.specialty,
      },
      slots: p.appointments.map((a) => ({
        id: a.id,
        providerId: a.providerId,
        patientId: a.patientId,
        patientName: a.patient?.fullName ?? null,
        startsAt: a.startsAt.toISOString(),
        endsAt: a.endsAt.toISOString(),
        startTimeLocal: formatClinicTime(a.startsAt),
        endTimeLocal: formatClinicTime(a.endsAt),
        durationMinutes: a.durationMinutes,
        status: a.status as AppointmentStatus,
        archivedAt: a.archivedAt ? a.archivedAt.toISOString() : null,
      })),
    })),
  };
}

export async function listProviders(
  actor: AuthUser,
  includeAll = false
): Promise<ProviderOption[]> {
  if (!includeAll && actor.role === Role.PROVIDER && !actor.providerId) {
    return [];
  }

  return prisma.provider.findMany({
    where: {
      active: true,
      ...(!includeAll && actor.role === Role.PROVIDER && actor.providerId
        ? { id: actor.providerId }
        : {}),
    },
    orderBy: { displayName: "asc" },
    select: {
      id: true,
      displayName: true,
      specialty: true,
    },
  });
}

export async function searchPatients(q: string): Promise<PatientOption[]> {
  const query = q.trim();
  return prisma.patient.findMany({
    where: query
      ? {
          OR: [
            { fullName: { contains: query, mode: "insensitive" } },
            { phone: { contains: query, mode: "insensitive" } },
          ],
        }
      : undefined,
    orderBy: { fullName: "asc" },
    take: 20,
    select: {
      id: true,
      fullName: true,
      phone: true,
      email: true,
    },
  });
}
