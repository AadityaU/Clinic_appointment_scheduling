import { z } from "zod";
import { AppointmentStatus } from "../enums";

export const addSupportingProviderSchema = z.object({
  providerId: z.string().uuid("Valid providerId is required"),
});

export type AddSupportingProviderInput = z.infer<
  typeof addSupportingProviderSchema
>;

export const myAppointmentsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export interface SupportingProviderItem {
  providerId: string;
  displayName: string;
  specialty: string;
  addedAt: string;
}

export type CareTeamRole = "SCHEDULING" | "SUPPORTING";

export interface MyAppointmentItem {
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
  myRole: CareTeamRole;
}

export interface MyAppointmentsResponse {
  items: MyAppointmentItem[];
  total: number;
  page: number;
  pageSize: number;
}
