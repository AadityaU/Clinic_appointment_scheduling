import { addDays, addMinutes, parseISO } from "date-fns";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";

export function getClinicTz(): string {
  return process.env.CLINIC_TZ ?? "Asia/Kolkata";
}

export function clinicDateAndTimeToUtc(date: string, time: string): Date {
  return fromZonedTime(`${date}T${time}:00`, getClinicTz());
}

export function clinicDayRangeUtc(date: string): { dayStart: Date; dayEnd: Date } {
  const tz = getClinicTz();
  const dayStart = fromZonedTime(`${date}T00:00:00`, tz);
  const nextDate = formatInTimeZone(addDays(parseISO(`${date}T12:00:00Z`), 1), "UTC", "yyyy-MM-dd");
  const dayEnd = fromZonedTime(`${nextDate}T00:00:00`, tz);
  return { dayStart, dayEnd };
}

export function formatClinicTime(date: Date): string {
  return formatInTimeZone(date, getClinicTz(), "HH:mm");
}

export function formatClinicDate(date: Date): string {
  return formatInTimeZone(date, getClinicTz(), "yyyy-MM-dd");
}

export function formatClinicDateTime(date: Date): string {
  return formatInTimeZone(date, getClinicTz(), "d MMM yyyy, HH:mm");
}

export function formatConflictWindow(startsAt: Date, endsAt: Date): string {
  const tz = getClinicTz();
  const start = formatInTimeZone(startsAt, tz, "HH:mm");
  const end = formatInTimeZone(endsAt, tz, "HH:mm");
  const day = formatInTimeZone(startsAt, tz, "d MMM");
  return `${start}–${end} on ${day}`;
}

export function computeSlotEnd(startsAt: Date, durationMinutes: number): Date {
  return addMinutes(startsAt, durationMinutes);
}
