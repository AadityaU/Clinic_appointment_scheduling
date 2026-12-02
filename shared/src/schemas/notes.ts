import { z } from "zod";
import { AppointmentStatus, Role } from "../enums";

export const createNoteSchema = z.object({
  body: z
    .string()
    .trim()
    .min(1, "Note text is required")
    .max(5000, "Note text must be at most 5000 characters"),
});

export type CreateNoteInput = z.infer<typeof createNoteSchema>;

export const updateNoteSchema = createNoteSchema;
export type UpdateNoteInput = z.infer<typeof updateNoteSchema>;

export interface VisitNoteItem {
  id: string;
  appointmentId: string;
  authorUserId: string;
  authorName: string;
  body: string;
  createdAt: string;
  updatedAt: string;
  createdAtLocal: string;
  updatedAtLocal: string;
}

export type AppointmentEventTypeValue =
  | "CREATED"
  | "STATUS_CHANGED"
  | "CANCELLED"
  | "SUPPORT_ADDED"
  | "SUPPORT_REMOVED"
  | "NOTE_ADDED"
  | "ARCHIVED"
  | "RESTORED"
  | "REASSIGNED"
  | "SLOT_EDITED";

export interface TimelineEventItem {
  id: string;
  appointmentId: string;
  actorUserId: string;
  actorName: string;
  actorRole: Role;
  type: AppointmentEventTypeValue;
  fromStatus: AppointmentStatus | null;
  toStatus: AppointmentStatus | null;
  payload: Record<string, unknown> | null;
  createdAt: string;
  createdAtLocal: string;
}
