import { AppointmentStatus } from "../enums";

export interface DashboardTiles {
  appointmentsToday: number;
  checkedInNow: number;
  noShowsThisWeek: number;
  confirmedUpcoming: number;
}

export interface ProviderBreakdownItem {
  providerId: string;
  providerName: string;
  count: number;
}

export interface StatusBreakdownItem {
  status: AppointmentStatus;
  count: number;
}

export interface WeeklyNoShowPoint {
  weekStart: string;
  label: string;
  noShowCount: number;
  totalRelevant: number;
  rate: number | null;
}

export interface DashboardResponse {
  clinicTz: string;
  tiles: DashboardTiles;
  byProvider: ProviderBreakdownItem[];
  byStatus: StatusBreakdownItem[];
  weeklyNoShowRate: WeeklyNoShowPoint[];
}
