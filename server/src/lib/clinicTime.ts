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

export function getClinicWeekBounds(
  now: Date,
  timeZone = getClinicTz()
): { weekStartStr: string; weekStart: Date; weekEnd: Date } {
  const todayStr = formatInTimeZone(now, timeZone, "yyyy-MM-dd");
  const isoDay = Number(formatInTimeZone(now, timeZone, "i")); // 1=Mon..7=Sun
  const mondayNoonUtc = addDays(parseISO(`${todayStr}T12:00:00Z`), -(isoDay - 1));
  const weekStartStr = formatInTimeZone(mondayNoonUtc, "UTC", "yyyy-MM-dd");
  const nextMondayStr = formatInTimeZone(
    addDays(mondayNoonUtc, 7),
    "UTC",
    "yyyy-MM-dd"
  );
  return {
    weekStartStr,
    weekStart: fromZonedTime(`${weekStartStr}T00:00:00`, timeZone),
    weekEnd: fromZonedTime(`${nextMondayStr}T00:00:00`, timeZone),
  };
}

export function getLastNWeekBuckets(
  now: Date,
  weeks = 8,
  timeZone = getClinicTz()
): {
  buckets: { weekStart: string; label: string }[];
  rangeStart: Date;
  rangeEnd: Date;
} {
  const { weekStartStr, weekEnd } = getClinicWeekBounds(now, timeZone);
  const currentMondayNoonUtc = parseISO(`${weekStartStr}T12:00:00Z`);

  const buckets: { weekStart: string; label: string }[] = [];
  for (let i = weeks - 1; i >= 0; i--) {
    const monday = addDays(currentMondayNoonUtc, -7 * i);
    buckets.push({
      weekStart: formatInTimeZone(monday, "UTC", "yyyy-MM-dd"),
      label: formatInTimeZone(monday, "UTC", "d MMM"),
    });
  }

  const rangeStart = fromZonedTime(`${buckets[0].weekStart}T00:00:00`, timeZone);
  return { buckets, rangeStart, rangeEnd: weekEnd };
}
