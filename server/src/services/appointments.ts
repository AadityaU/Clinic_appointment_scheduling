import {
  AppointmentStatus,
  Role,
  type AppointmentDetailResponse,
  type AppointmentListQuery,
  type AppointmentListResponse,
  type AppointmentSortField,
  type AuthUser,
  type SortDirection,
} from "@clinic/shared";
import type { Prisma } from "@prisma/client";
import { prisma } from "../db";
import {
  allowedNextStatuses,
  assertTransition,
} from "../domain/appointmentStateMachine";
import {
  assertPolicy,
  canTransition,
  canViewAppointment,
} from "../domain/policy";
import {
  clinicDayRangeUtc,
  formatClinicDate,
  formatClinicTime,
  getClinicTz,
} from "../lib/clinicTime";
import { ConflictError, NotFoundError } from "../middleware/errors";

function buildOrderBy(
  sort: AppointmentSortField,
  dir: SortDirection
): Prisma.AppointmentOrderByWithRelationInput[] {
  switch (sort) {
    case "status":
      return [{ status: dir }, { startsAt: "asc" }];
    case "provider":
      return [{ provider: { displayName: dir } }, { startsAt: "asc" }];
    case "startsAt":
    default:
      return [{ startsAt: dir }];
  }
}

export async function listAppointments(
  actor: AuthUser,
  query: AppointmentListQuery
): Promise<AppointmentListResponse> {
  if (actor.role === Role.PROVIDER && !actor.providerId) {
    return { items: [], total: 0, page: query.page, pageSize: query.pageSize };
  }

  const andConditions: Prisma.AppointmentWhereInput[] = [];

  // Goal 6: Exclude archived by default; only front desk may include archived rows.
  if (!(actor.role === Role.FRONT_DESK && query.includeArchived)) {
    andConditions.push({ archivedAt: null });
  }

  // Goal 1 & 6: Providers are always scoped server-side to their own + supporting appointments.
  if (actor.role === Role.PROVIDER && actor.providerId) {
    andConditions.push({
      OR: [
        { providerId: actor.providerId },
        { supportingProviders: { some: { providerId: actor.providerId } } },
      ],
    });
  }

  if (query.providerId) {
    andConditions.push({ providerId: query.providerId });
  }

  if (query.status) {
    andConditions.push({ status: query.status });
  }

  if (query.q) {
    andConditions.push({
      patient: {
        fullName: { contains: query.q, mode: "insensitive" },
      },
    });
  }

  if (query.from) {
    const { dayStart } = clinicDayRangeUtc(query.from);
    andConditions.push({ startsAt: { gte: dayStart } });
  }

  if (query.to) {
    const { dayEnd } = clinicDayRangeUtc(query.to);
    andConditions.push({ startsAt: { lt: dayEnd } });
  }

  const where: Prisma.AppointmentWhereInput =
    andConditions.length > 0 ? { AND: andConditions } : {};

  const orderBy = buildOrderBy(query.sort, query.dir);

  const [rows, total] = await prisma.$transaction([
    prisma.appointment.findMany({
      where,
      orderBy,
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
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
      archivedAt: row.archivedAt ? row.archivedAt.toISOString() : null,
    })),
    total,
    page: query.page,
    pageSize: query.pageSize,
  };
}

export async function getAppointmentDetail(
  actor: AuthUser,
  id: string,
  now: Date
): Promise<AppointmentDetailResponse> {
  const appt = await prisma.appointment.findUnique({
    where: { id },
    include: {
      provider: { select: { id: true, displayName: true, specialty: true } },
      patient: { select: { id: true, fullName: true, phone: true, email: true } },
      supportingProviders: {
        orderBy: { addedAt: "asc" },
        select: {
          providerId: true,
          addedAt: true,
          provider: {
            select: { displayName: true, specialty: true },
          },
        },
      },
    },
  });

  if (!appt) {
    throw new NotFoundError("Appointment not found");
  }

  const supportingIds = appt.supportingProviders.map((sp) => sp.providerId);
  assertPolicy(
    canViewAppointment(actor, appt, supportingIds),
    "You do not have permission to view this appointment"
  );

  const status = appt.status as AppointmentStatus;
  const allowedActions =
    appt.archivedAt !== null
      ? []
      : allowedNextStatuses({ status, startsAt: appt.startsAt }, now).filter(
          (to) => canTransition(actor, appt, to)
        );

  return {
    id: appt.id,
    providerId: appt.providerId,
    providerName: appt.provider.displayName,
    providerSpecialty: appt.provider.specialty,
    patientId: appt.patientId,
    patientName: appt.patient?.fullName ?? null,
    patientPhone: appt.patient?.phone ?? null,
    patientEmail: appt.patient?.email ?? null,
    startsAt: appt.startsAt.toISOString(),
    endsAt: appt.endsAt.toISOString(),
    dateLocal: formatClinicDate(appt.startsAt),
    startTimeLocal: formatClinicTime(appt.startsAt),
    endTimeLocal: formatClinicTime(appt.endsAt),
    durationMinutes: appt.durationMinutes,
    status,
    cancelReason: appt.cancelReason,
    archivedAt: appt.archivedAt ? appt.archivedAt.toISOString() : null,
    clinicTz: getClinicTz(),
    allowedActions,
    supportingProviders: appt.supportingProviders.map((sp) => ({
      providerId: sp.providerId,
      displayName: sp.provider.displayName,
      specialty: sp.provider.specialty,
      addedAt: sp.addedAt.toISOString(),
    })),
  };
}

export async function transitionAppointment(
  actor: AuthUser,
  id: string,
  to: AppointmentStatus,
  reason: string | undefined,
  now: Date
): Promise<AppointmentDetailResponse> {
  await prisma.$transaction(async (tx) => {
    const appt = await tx.appointment.findUnique({
      where: { id },
      select: {
        id: true,
        providerId: true,
        startsAt: true,
        status: true,
        archivedAt: true,
      },
    });

    if (!appt) {
      throw new NotFoundError("Appointment not found");
    }

    if (appt.archivedAt !== null) {
      throw new ConflictError("Archived appointments cannot be transitioned");
    }

    assertPolicy(
      canTransition(actor, appt, to),
      "You do not have permission to perform this status change"
    );

    const fromStatus = appt.status as AppointmentStatus;
    assertTransition(fromStatus, to, {
      now,
      startsAt: appt.startsAt,
      cancelReason: reason,
    });

    const trimmedReason = reason?.trim();
    const updated = await tx.appointment.updateMany({
      where: { id, status: appt.status },
      data: {
        status: to,
        ...(to === AppointmentStatus.CANCELLED && trimmedReason
          ? { cancelReason: trimmedReason }
          : {}),
      },
    });

    if (updated.count === 0) {
      throw new ConflictError("status changed by someone else, refresh");
    }

    await tx.appointmentEvent.create({
      data: {
        appointmentId: id,
        actorUserId: actor.id,
        type: to === AppointmentStatus.CANCELLED ? "CANCELLED" : "STATUS_CHANGED",
        fromStatus,
        toStatus: to,
        ...(to === AppointmentStatus.CANCELLED && trimmedReason
          ? { payload: { reason: trimmedReason } }
          : {}),
      },
    });
  });

  return getAppointmentDetail(actor, id, now);
}
