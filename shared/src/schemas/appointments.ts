import { z } from "zod";
import { AppointmentStatus } from "../enums";
import type { SupportingProviderItem } from "./careTeam";

export const transitionAppointmentSchema = z.object({
  to: z.nativeEnum(AppointmentStatus),
  reason: z.string().optional(),
});

export type TransitionAppointmentInput = z.infer<
  typeof transitionAppointmentSchema
>;

const dateRegex = /^\d{4}-\d{2}-\d{2}$/;

export const appointmentListQuerySchema = z.object({
  q: z.string().trim().optional().default(""),
  providerId: z
    .string()
    .uuid("Invalid providerId")
    .optional()
    .or(z.literal(""))
    .transform((v) => v || undefined),
  status: z
    .nativeEnum(AppointmentStatus)
    .optional()
    .or(z.literal(""))
    .transform((v) => v || undefined),
  from: z
    .string()
    .regex(dateRegex, "from must be YYYY-MM-DD")
    .optional()
    .or(z.literal(""))
    .transform((v) => v || undefined),
  to: z
    .string()
    .regex(dateRegex, "to must be YYYY-MM-DD")
    .optional()
    .or(z.literal(""))
    .transform((v) => v || undefined),
  sort: z.enum(["startsAt", "status", "provider"]).default("startsAt"),
  dir: z.enum(["asc", "desc"]).default("desc"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  includeArchived: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
});

export type AppointmentListQuery = z.infer<typeof appointmentListQuerySchema>;
export type AppointmentSortField = AppointmentListQuery["sort"];
export type SortDirection = AppointmentListQuery["dir"];

export interface AppointmentListItem {
  id: string;
  providerId: string;
  providerName: string;
  patientId: string | null;
  patientName: string | null;
  startsAt: string;
  endsAt: string;
  dateLocal: string;
  startTimeLocal: string;
  endTimeLocal: string;
  durationMinutes: number;
  status: AppointmentStatus;
  archivedAt: string | null;
}

export interface AppointmentListResponse {
  items: AppointmentListItem[];
  total: number;
  page: number;
  pageSize: number;
}

export interface AppointmentDetailResponse {
  id: string;
  providerId: string;
  providerName: string;
  providerSpecialty: string;
  patientId: string | null;
  patientName: string | null;
  patientPhone: string | null;
  patientEmail: string | null;
  startsAt: string;
  endsAt: string;
  dateLocal: string;
  startTimeLocal: string;
  endTimeLocal: string;
  durationMinutes: number;
  status: AppointmentStatus;
  cancelReason: string | null;
  archivedAt: string | null;
  clinicTz: string;
  allowedActions: AppointmentStatus[];
  supportingProviders: SupportingProviderItem[];
}
