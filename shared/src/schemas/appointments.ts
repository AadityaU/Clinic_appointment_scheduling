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
