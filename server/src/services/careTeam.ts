import {
  AppointmentStatus,
  Role,
  type AuthUser,
  type MyAppointmentsResponse,
  type SupportingProviderItem,
} from "@clinic/shared";
import { prisma } from "../db";
import { assertPolicy, canManageCareTeam } from "../domain/policy";
import { formatClinicDate, formatClinicTime } from "../lib/clinicTime";
import {
  ConflictError,
  ForbiddenError,
  InvalidTransitionError,
  NotFoundError,
} from "../middleware/errors";

export async function addSupportingProvider(
  actor: AuthUser,
  appointmentId: string,
  providerId: string
): Promise<SupportingProviderItem> {
  const appt = await prisma.appointment.findUnique({
    where: { id: appointmentId },
    select: { id: true, providerId: true, archivedAt: true },
  });

  if (!appt) {
    throw new NotFoundError("Appointment not found");
  }

  assertPolicy(
    canManageCareTeam(actor, appt),
    "Only front desk or the scheduling provider can manage the care team"
  );

  // Rule 5: A provider cannot be added as a supporting provider on their own scheduled appointment.
  if (appt.providerId === providerId) {
    throw new InvalidTransitionError(
      "The scheduling provider cannot be added as a supporting provider"
    );
  }

  const provider = await prisma.provider.findUnique({
    where: { id: providerId },
    select: { id: true, displayName: true, specialty: true, active: true },
  });

  if (!provider || !provider.active) {
    throw new NotFoundError("Provider not found");
  }

  const existing = await prisma.appointmentSupportingProvider.findUnique({
    where: {
      appointmentId_providerId: { appointmentId, providerId },
    },
    select: { appointmentId: true },
  });

  if (existing) {
    throw new ConflictError("Provider is already on the care team");
  }

  const created = await prisma.$transaction(async (tx) => {
    const row = await tx.appointmentSupportingProvider.create({
      data: {
        appointmentId,
        providerId,
        addedBy: actor.id,
      },
    });

    await tx.appointmentEvent.create({
      data: {
        appointmentId,
        actorUserId: actor.id,
        type: "SUPPORT_ADDED",
        payload: {
          providerId,
          providerName: provider.displayName,
        },
      },
    });

    return row;
  });

  return {
    providerId: provider.id,
    displayName: provider.displayName,
    specialty: provider.specialty,
    addedAt: created.addedAt.toISOString(),
  };
}

export async function removeSupportingProvider(
  actor: AuthUser,
  appointmentId: string,
  providerId: string
): Promise<void> {
  const appt = await prisma.appointment.findUnique({
    where: { id: appointmentId },
    select: { id: true, providerId: true },
  });

  if (!appt) {
    throw new NotFoundError("Appointment not found");
  }

  assertPolicy(
    canManageCareTeam(actor, appt),
    "Only front desk or the scheduling provider can manage the care team"
  );

  const existing = await prisma.appointmentSupportingProvider.findUnique({
    where: {
      appointmentId_providerId: { appointmentId, providerId },
    },
    include: {
      provider: { select: { displayName: true } },
    },
  });

  if (!existing) {
    throw new NotFoundError("Supporting provider not found on this appointment");
  }

  await prisma.$transaction(async (tx) => {
    // Rule 5 & 9: Remove only the join row; keep the SUPPORT_ADDED/SUPPORT_REMOVED history.
    await tx.appointmentSupportingProvider.delete({
      where: {
        appointmentId_providerId: { appointmentId, providerId },
      },
    });

    await tx.appointmentEvent.create({
      data: {
        appointmentId,
        actorUserId: actor.id,
        type: "SUPPORT_REMOVED",
        payload: {
          providerId,
          providerName: existing.provider.displayName,
        },
      },
    });
  });
}

export async function getMyAppointments(
  actor: AuthUser,
  page: number,
  pageSize: number
): Promise<MyAppointmentsResponse> {
  if (actor.role !== Role.PROVIDER) {
    throw new ForbiddenError("Only providers can access their appointment list");
  }

  if (!actor.providerId) {
    return { items: [], total: 0, page, pageSize };
  }

  const providerId = actor.providerId;
  const where = {
    archivedAt: null,
    OR: [
      { providerId },
      { supportingProviders: { some: { providerId } } },
    ],
  };

  const [rows, total] = await prisma.$transaction([
    prisma.appointment.findMany({
      where,
      orderBy: { startsAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        provider: { select: { displayName: true } },
        patient: { select: { fullName: true } },
      },
    }),
    prisma.appointment.count({ where }),
  ]);

  return {
    items: rows.map((row) => ({
      id: row.id,
      providerId: row.providerId,
      providerName: row.provider.displayName,
      patientId: row.patientId,
      patientName: row.patient?.fullName ?? null,
      startsAt: row.startsAt.toISOString(),
      endsAt: row.endsAt.toISOString(),
      dateLocal: formatClinicDate(row.startsAt),
      startTimeLocal: formatClinicTime(row.startsAt),
      endTimeLocal: formatClinicTime(row.endsAt),
      durationMinutes: row.durationMinutes,
      status: row.status as AppointmentStatus,
      myRole: row.providerId === providerId ? "SCHEDULING" : "SUPPORTING",
    })),
    total,
    page,
    pageSize,
  };
}
