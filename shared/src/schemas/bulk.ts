import { z } from "zod";
import { AppointmentStatus } from "../enums";

const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
const timeRegex = /^([01]\d|2[0-3]):[0-5]\d$/;

export const WEEKDAYS = [
  "MON",
  "TUE",
  "WED",
  "THU",
  "FRI",
  "SAT",
  "SUN",
] as const;

export type Weekday = (typeof WEEKDAYS)[number];

export const weeklyBlockSchema = z
  .object({
    weekday: z.enum(WEEKDAYS),
    start: z.string().regex(timeRegex, "Start time must be HH:mm"),
    end: z.string().regex(timeRegex, "End time must be HH:mm"),
  })
  .refine((b) => b.end > b.start, {
    message: "Block end time must be after start time",
  });

export type WeeklyBlockInput = z.infer<typeof weeklyBlockSchema>;

export const bulkCreateSlotsSchema = z
  .object({
    providerId: z.string().uuid("Valid providerId is required"),
    fromDate: z.string().regex(dateRegex, "fromDate must be YYYY-MM-DD"),
    toDate: z.string().regex(dateRegex, "toDate must be YYYY-MM-DD"),
    pattern: z
      .array(weeklyBlockSchema)
      .min(1, "Add at least one weekly time block"),
    slotDurationMinutes: z
      .number()
      .int("Duration must be an integer")
      .min(5, "Duration must be at least 5 minutes")
      .max(480, "Duration must be at most 480 minutes"),
  })
  .refine((val) => val.toDate >= val.fromDate, {
    message: "toDate must be on or after fromDate",
  });

export type BulkCreateSlotsInput = z.infer<typeof bulkCreateSlotsSchema>;

export const scheduleExportQuerySchema = z.object({
  date: z.string().regex(dateRegex, "date must be YYYY-MM-DD"),
  providerId: z
    .string()
    .uuid("Invalid providerId")
    .optional()
    .or(z.literal(""))
    .transform((v) => v || undefined),
});

export interface BulkCreatedSlot {
  id: string;
  startsAt: string;
  endsAt: string;
  dateLocal: string;
  startTimeLocal: string;
  endTimeLocal: string;
  durationMinutes: number;
  status: AppointmentStatus;
}

export interface BulkSkippedSlot {
  startsAt: string;
  dateLocal: string;
  startTimeLocal: string;
  endTimeLocal: string;
  reason: string;
  conflictingAppointmentId: string | null;
}

export interface BulkCreateSlotsResponse {
  created: BulkCreatedSlot[];
  skipped: BulkSkippedSlot[];
}
