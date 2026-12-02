import {
  AppointmentStatus,
  Role,
  type AppointmentEventTypeValue,
  type AuthUser,
  type TimelineEventItem,
  type VisitNoteItem,
} from "@clinic/shared";
import { prisma } from "../db";
import {
  assertPolicy,
  canEditNote,
  canViewAppointment,
  canWriteNote,
} from "../domain/policy";
import { formatClinicDateTime } from "../lib/clinicTime";
import { NotFoundError } from "../middleware/errors";

async function loadAppointmentWithSupport(appointmentId: string) {
  const appt = await prisma.appointment.findUnique({
    where: { id: appointmentId },
    select: {
      id: true,
      providerId: true,
      supportingProviders: { select: { providerId: true } },
    },
  });

  if (!appt) {
    throw new NotFoundError("Appointment not found");
  }

  return {
    appt,
    supportingIds: appt.supportingProviders.map((sp) => sp.providerId),
  };
}

function toVisitNoteItem(note: {
  id: string;
  appointmentId: string;
  authorUserId: string;
  body: string;
  createdAt: Date;
  updatedAt: Date;
  author: { name: string };
}): VisitNoteItem {
  return {
    id: note.id,
    appointmentId: note.appointmentId,
    authorUserId: note.authorUserId,
    authorName: note.author.name,
    body: note.body,
    createdAt: note.createdAt.toISOString(),
    updatedAt: note.updatedAt.toISOString(),
    createdAtLocal: formatClinicDateTime(note.createdAt),
    updatedAtLocal: formatClinicDateTime(note.updatedAt),
  };
}

export async function listNotes(
  actor: AuthUser,
  appointmentId: string
): Promise<VisitNoteItem[]> {
  const { appt, supportingIds } = await loadAppointmentWithSupport(appointmentId);
  assertPolicy(
    canViewAppointment(actor, appt, supportingIds),
    "You do not have permission to view notes for this appointment"
  );

  const notes = await prisma.visitNote.findMany({
    where: { appointmentId },
    orderBy: { createdAt: "asc" },
    include: { author: { select: { name: true } } },
  });

  return notes.map(toVisitNoteItem);
}

export async function addNote(
  actor: AuthUser,
  appointmentId: string,
  body: string,
  now: Date
): Promise<VisitNoteItem> {
  const { appt, supportingIds } = await loadAppointmentWithSupport(appointmentId);
  assertPolicy(
    canWriteNote(actor, appt, supportingIds),
    "Only providers on the appointment care team can add visit notes"
  );

  const created = await prisma.$transaction(async (tx) => {
    const note = await tx.visitNote.create({
      data: {
        appointmentId,
        authorUserId: actor.id,
        body,
        createdAt: now,
        updatedAt: now,
      },
      include: { author: { select: { name: true } } },
    });

    // Rule 9: Snapshot author, time, and text into the append-only event log.
    await tx.appointmentEvent.create({
      data: {
        appointmentId,
        actorUserId: actor.id,
        type: "NOTE_ADDED",
        payload: {
          noteId: note.id,
          authorName: actor.name,
          writtenAt: now.toISOString(),
          text: body,
        },
        createdAt: now,
      },
    });

    return note;
  });

  return toVisitNoteItem(created);
}

export async function editNote(
  actor: AuthUser,
  noteId: string,
  body: string
): Promise<VisitNoteItem> {
  const existing = await prisma.visitNote.findUnique({
    where: { id: noteId },
    include: { author: { select: { name: true } } },
  });

  if (!existing) {
    throw new NotFoundError("Visit note not found");
  }

  assertPolicy(
    canEditNote(actor, existing),
    "Only the author of a visit note can edit it"
  );

  const updated = await prisma.visitNote.update({
    where: { id: noteId },
    data: { body },
    include: { author: { select: { name: true } } },
  });

  return toVisitNoteItem(updated);
}

export async function getTimeline(
  actor: AuthUser,
  appointmentId: string
): Promise<TimelineEventItem[]> {
  const { appt, supportingIds } = await loadAppointmentWithSupport(appointmentId);
  assertPolicy(
    canViewAppointment(actor, appt, supportingIds),
    "You do not have permission to view this appointment timeline"
  );

  const events = await prisma.appointmentEvent.findMany({
    where: { appointmentId },
    orderBy: { createdAt: "asc" },
    include: { actor: { select: { name: true, role: true } } },
  });

  return events.map((ev) => ({
    id: ev.id,
    appointmentId: ev.appointmentId,
    actorUserId: ev.actorUserId,
    actorName: ev.actor.name,
    actorRole: ev.actor.role as Role,
    type: ev.type as AppointmentEventTypeValue,
    fromStatus: (ev.fromStatus as AppointmentStatus | null) ?? null,
    toStatus: (ev.toStatus as AppointmentStatus | null) ?? null,
    payload:
      ev.payload && typeof ev.payload === "object" && !Array.isArray(ev.payload)
        ? (ev.payload as Record<string, unknown>)
        : null,
    createdAt: ev.createdAt.toISOString(),
    createdAtLocal: formatClinicDateTime(ev.createdAt),
  }));
}
