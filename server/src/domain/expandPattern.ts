import type { Weekday, WeeklyBlockInput } from "@clinic/shared";
import { addDays, addMinutes, parseISO } from "date-fns";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { InvalidTransitionError } from "../middleware/errors";

export const MAX_BULK_SLOTS = 1000;

const UTC_DAY_TO_WEEKDAY: Record<number, Weekday> = {
  0: "SUN",
  1: "MON",
  2: "TUE",
  3: "WED",
  4: "THU",
  5: "FRI",
  6: "SAT",
};

export interface ExpandedSlotCandidate {
  dateLocal: string;
  startTimeLocal: string;
  endTimeLocal: string;
  startsAt: Date;
  endsAt: Date;
  durationMinutes: number;
}

export function expandPattern(params: {
  fromDate: string;
  toDate: string;
  pattern: WeeklyBlockInput[];
  slotDurationMinutes: number;
  timeZone: string;
}): ExpandedSlotCandidate[] {
  const { fromDate, toDate, pattern, slotDurationMinutes, timeZone } = params;
  const results: ExpandedSlotCandidate[] = [];

  let dayCursor = parseISO(`${fromDate}T12:00:00Z`);
  const endDay = parseISO(`${toDate}T12:00:00Z`);

  while (dayCursor.getTime() <= endDay.getTime()) {
    const dateStr = formatInTimeZone(dayCursor, "UTC", "yyyy-MM-dd");
    const weekday = UTC_DAY_TO_WEEKDAY[dayCursor.getUTCDay()];

    const matchingBlocks = pattern.filter((b) => b.weekday === weekday);

    for (const block of matchingBlocks) {
      const blockStartUtc = fromZonedTime(`${dateStr}T${block.start}:00`, timeZone);
      const blockEndUtc = fromZonedTime(`${dateStr}T${block.end}:00`, timeZone);

      let slotStart = blockStartUtc;
      while (true) {
        const slotEnd = addMinutes(slotStart, slotDurationMinutes);
        if (slotEnd.getTime() > blockEndUtc.getTime()) {
          break;
        }

        results.push({
          dateLocal: dateStr,
          startTimeLocal: formatInTimeZone(slotStart, timeZone, "HH:mm"),
          endTimeLocal: formatInTimeZone(slotEnd, timeZone, "HH:mm"),
          startsAt: slotStart,
          endsAt: slotEnd,
          durationMinutes: slotDurationMinutes,
        });

        if (results.length > MAX_BULK_SLOTS) {
          throw new InvalidTransitionError(
            `Cannot generate more than ${MAX_BULK_SLOTS} slots in one action`
          );
        }

        slotStart = slotEnd;
      }
    }

    dayCursor = addDays(dayCursor, 1);
  }

  return results;
}
