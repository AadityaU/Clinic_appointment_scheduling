export interface AlertItem {
  appointmentId: string;
  startsAt: string;
  endsAt: string;
  dateLocal: string;
  startTimeLocal: string;
  endTimeLocal: string;
  providerId: string;
  providerName: string;
  patientId: string | null;
  patientName: string | null;
  patientPhone: string | null;
  inFinalHour: boolean;
  dismissedBeforeFinalHour: boolean;
}

export interface AlertCountResponse {
  count: number;
}
