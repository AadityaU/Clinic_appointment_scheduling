import crypto from "node:crypto";
import {
  AppointmentStatus,
  Role,
  type AuthUser,
  type BulkCreatedSlot,
  type BulkCreateSlotsInput,
  type BulkCreateSlotsResponse,
  type BulkSkippedSlot,
} from "@clinic/shared";
import { prisma } from "../db";
import {
  expandPattern,
  type ExpandedSlotCandidate,
} from "../domain/expandPattern";
import { assertPolicy } from "../domain/policy";
import {
  clinicDayRangeUtc,
  formatClinicTime,
  getClinicTz,
} from "../lib/clinicTime";
import { ForbiddenError, NotFoundError } from "../middleware/errors";

function isExclusionError(err: unknown): boolean {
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

export async function bulkCreateSlots(
  actor: AuthUser,
  input: BulkCreateSlotsInput
): Promise<BulkCreateSlotsResponse> {
  assertPolicy(
    actor.role === Role.FRONT_DESK,
    "Only front-desk staff can bulk generate slots"
  );

  const provider = await prisma.provider.findUnique({
    where: { id: input.providerId },
    select: { id: true, displayName: true, active: true },
  });
  if (!provider || !provider.active) {
    throw new NotFoundError("Provider not found");
  }

  const candidates = expandPattern({
    fromDate: input.fromDate,
    toDate: input.toDate,
    pattern: input.pattern,
    slotDurationMinutes: input.slotDurationMinutes,
    timeZone: getClinicTz(),
  });

  if (candidates.length === 0) {
    return { created: [], skipped: [] };
  }

  const minStart = new Date(
    Math.min(...candidates.map((c) => c.startsAt.getTime()))
  );
  const maxEnd = new Date(
    Math.max(...candidates.map((c) => c.endsAt.getTime()))
  );

  const existingBookings = await prisma.appointment.findMany({
    where: {
      providerId: provider.id,
      archivedAt: null,
      status: { not: AppointmentStatus.CANCELLED },
      startsAt: { lt: maxEnd },
      endsAt: { gt: minStart },
    },
    select: { id: true, startsAt: true, endsAt: true, status: true },
  });

  interface PreparedSlot {
    id: string;
    candidate: ExpandedSlotCandidate;
  }

  const toCreate: PreparedSlot[] = [];
  const skipped: BulkSkippedSlot[] = [];

  for (const candidate of candidates) {
    const conflict = existingBookings.find(
      (b) =>
        b.startsAt.getTime() < candidate.endsAt.getTime() &&
        b.endsAt.getTime() > candidate.startsAt.getTime()
    );

    if (conflict) {
      skipped.push({
        startsAt: candidate.startsAt.toISOString(),
        dateLocal: candidate.dateLocal,
        startTimeLocal: candidate.startTimeLocal,
        endTimeLocal: candidate.endTimeLocal,
        reason: `Overlaps existing ${conflict.status} slot`,
        conflictingAppointmentId: conflict.id,
      });
      continue;
    }

    const selfOverlap = toCreate.find(
      (p) =>
        p.candidate.startsAt.getTime() < candidate.endsAt.getTime() &&
        p.candidate.endsAt.getTime() > candidate.startsAt.getTime()
    );
    if (selfOverlap) {
      skipped.push({
        startsAt: candidate.startsAt.toISOString(),
        dateLocal: candidate.dateLocal,
        startTimeLocal: candidate.startTimeLocal,
        endTimeLocal: candidate.endTimeLocal,
        reason: "Overlaps another block in the same pattern",
        conflictingAppointmentId: null,
      });
      continue;
    }

    toCreate.push({ id: crypto.randomUUID(), candidate });
  }

  if (toCreate.length === 0) {
    return { created: [], skipped };
  }

  const toCreatedItem = (p: PreparedSlot): BulkCreatedSlot => ({
    id: p.id,
    startsAt: p.candidate.startsAt.toISOString(),
    endsAt: p.candidate.endsAt.toISOString(),
    dateLocal: p.candidate.dateLocal,
    startTimeLocal: p.candidate.startTimeLocal,
    endTimeLocal: p.candidate.endTimeLocal,
    durationMinutes: p.candidate.durationMinutes,
    status: AppointmentStatus.OPEN,
  });

  try {
    await prisma.$transaction(async (tx) => {
      await tx.appointment.createMany({
        data: toCreate.map((p) => ({
          id: p.id,
          providerId: provider.id,
          startsAt: p.candidate.startsAt,
          endsAt: p.candidate.endsAt,
          durationMinutes: p.candidate.durationMinutes,
          status: AppointmentStatus.OPEN,
          createdBy: actor.id,
        })),
      });

      await tx.appointmentEvent.createMany({
        data: toCreate.map((p) => ({
          appointmentId: p.id,
          actorUserId: actor.id,
          type: "CREATED" as const,
          toStatus: AppointmentStatus.OPEN,
          payload: {
            providerId: provider.id,
            startsAt: p.candidate.startsAt.toISOString(),
            endsAt: p.candidate.endsAt.toISOString(),
            durationMinutes: p.candidate.durationMinutes,
            bulk: true,
          },
        })),
      });
    });

    return { created: toCreate.map(toCreatedItem), skipped };
  } catch (err) {
    if (!isExclusionError(err)) {
      throw err;
    }

    // Race fallback: insert row-by-row and move any 23P01 collisions to skipped.
    const created: BulkCreatedSlot[] = [];
    for (const p of toCreate) {
      try {
        await prisma.$transaction(async (tx) => {
          await tx.appointment.create({
            data: {
              id: p.id,
              providerId: provider.id,
              startsAt: p.candidate.startsAt,
              endsAt: p.candidate.endsAt,
              durationMinutes: p.candidate.durationMinutes,
              status: AppointmentStatus.OPEN,
              createdBy: actor.id,
            },
          });

          await tx.appointmentEvent.create({
            data: {
              appointmentId: p.id,
              actorUserId: actor.id,
              type: "CREATED",
              toStatus: AppointmentStatus.OPEN,
              payload: {
                providerId: provider.id,
                startsAt: p.candidate.startsAt.toISOString(),
                endsAt: p.candidate.endsAt.toISOString(),
                durationMinutes: p.candidate.durationMinutes,
                bulk: true,
              },
            },
          });
        });
        created.push(toCreatedItem(p));
      } catch (rowErr) {
        if (isExclusionError(rowErr)) {
          skipped.push({
            startsAt: p.candidate.startsAt.toISOString(),
            dateLocal: p.candidate.dateLocal,
            startTimeLocal: p.candidate.startTimeLocal,
            endTimeLocal: p.candidate.endTimeLocal,
            reason: "Collided with a concurrent booking",
            conflictingAppointmentId: null,
          });
        } else {
          throw rowErr;
        }
      }
    }

    return { created, skipped };
  }
}

function escapeCsvCell(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export async function exportScheduleCsv(
  actor: AuthUser,
  date: string,
  providerId?: string
): Promise<string> {
  let effectiveProviderId = providerId;

  if (actor.role === Role.PROVIDER) {
    if (providerId && providerId !== actor.providerId) {
      throw new ForbiddenError("Providers can only export their own schedule");
    }
    if (!actor.providerId) {
      return "time,provider,patient,status,duration,supporting providers\n";
    }
    effectiveProviderId = actor.providerId;
  }

  const { dayStart, dayEnd } = clinicDayRangeUtc(date);

  const rows = await prisma.appointment.findMany({
    where: {
      archivedAt: null,
      startsAt: { gte: dayStart, lt: dayEnd },
      ...(effectiveProviderId ? { providerId: effectiveProviderId } : {}),
    },
    orderBy: [{ startsAt: "asc" }, { provider: { displayName: "asc" } }],
    include: {
      provider: { select: { displayName: true } },
      patient: { select: { fullName: true } },
      supportingProviders: {
        orderBy: { addedAt: "asc" },
        include: { provider: { select: { displayName: true } } },
      },
    },
  });

  const header = "time,provider,patient,status,duration,supporting providers";
  const lines = rows.map((row) => {
    const time = `${formatClinicTime(row.startsAt)}-${formatClinicTime(row.endsAt)}`;
    const providerName = row.provider.displayName;
    const patientName = row.patient?.fullName ?? "";
    const status = row.status;
    const duration = `${row.durationMinutes} min`;
    const supporting = row.supportingProviders
      .map((sp) => sp.provider.displayName)
      .join("; ");

    return [time, providerName, patientName, status, duration, supporting]
      .map(escapeCsvCell)
      .join(",");
  });

  return [header, ...lines].join("\n") + "\n";
}
