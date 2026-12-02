import { z } from "zod";
import { AppointmentStatus } from "../enums";

const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
const timeRegex = /^([01]\d|2[0-3]):[0-5]\d$/;

export const createSlotSchema = z.object({
  providerId: z.string().uuid("Valid providerId is required"),
  date: z.string().regex(dateRegex, "Date must be YYYY-MM-DD"),
  startTime: z.string().regex(timeRegex, "Start time must be HH:mm"),
  durationMinutes: z
    .number()
    .int("Duration must be an integer")
    .min(5, "Duration must be at least 5 minutes")
    .max(480, "Duration must be at most 480 minutes"),
});

export type CreateSlotInput = z.infer<typeof createSlotSchema>;

export const updateSlotSchema = z
  .object({
    providerId: z.string().uuid("Valid providerId is required").optional(),
    date: z.string().regex(dateRegex, "Date must be YYYY-MM-DD").optional(),
    startTime: z.string().regex(timeRegex, "Start time must be HH:mm").optional(),
    durationMinutes: z
      .number()
      .int("Duration must be an integer")
      .min(5, "Duration must be at least 5 minutes")
      .max(480, "Duration must be at most 480 minutes")
      .optional(),
  })
  .refine(
    (val) =>
      val.providerId !== undefined ||
      val.date !== undefined ||
      val.startTime !== undefined ||
      val.durationMinutes !== undefined,
    { message: "At least one field must be provided to update" }
  );

export type UpdateSlotInput = z.infer<typeof updateSlotSchema>;

export const reassignAppointmentSchema = z.object({
  providerId: z.string().uuid("Valid providerId is required"),
});

export type ReassignAppointmentInput = z.infer<typeof reassignAppointmentSchema>;

export const newPatientSchema = z.object({
  fullName: z.string().trim().min(1, "Patient name is required"),
  phone: z.string().trim().min(3, "Patient phone is required"),
  email: z.string().trim().email("Invalid email").optional().or(z.literal("")),
});

export const requestSlotSchema = z
  .object({
    patientId: z.string().uuid("Valid patientId is required").optional(),
    patient: newPatientSchema.optional(),
  })
  .refine((val) => Boolean(val.patientId) !== Boolean(val.patient), {
    message: "Provide either patientId or new patient details",
  });

export type RequestSlotInput = z.infer<typeof requestSlotSchema>;

export const scheduleQuerySchema = z.object({
  date: z.string().regex(dateRegex, "Date must be YYYY-MM-DD"),
  includeArchived: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
});

export interface ProviderOption {
  id: string;
  displayName: string;
  specialty: string;
}

export interface PatientOption {
  id: string;
  fullName: string;
  phone: string;
  email: string | null;
}

export interface ScheduleSlot {
  id: string;
  providerId: string;
  patientId: string | null;
  patientName: string | null;
  startsAt: string;
  endsAt: string;
  startTimeLocal: string;
  endTimeLocal: string;
  durationMinutes: number;
  status: AppointmentStatus;
  archivedAt: string | null;
}

export interface ScheduleProviderGroup {
  provider: ProviderOption;
  slots: ScheduleSlot[];
}

export interface ScheduleResponse {
  date: string;
  clinicTz: string;
  providers: ScheduleProviderGroup[];
}
