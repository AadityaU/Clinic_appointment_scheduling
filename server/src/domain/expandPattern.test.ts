import { describe, expect, it } from "vitest";
import { InvalidTransitionError } from "../middleware/errors";
import { expandPattern } from "./expandPattern";

describe("expandPattern", () => {
  it("expands matching weekdays across a date range in CLINIC_TZ", () => {
    // 2026-12-07 is Monday, 2026-12-09 is Wednesday
    const slots = expandPattern({
      fromDate: "2026-12-07",
      toDate: "2026-12-13",
      pattern: [
        { weekday: "MON", start: "09:00", end: "10:00" },
        { weekday: "WED", start: "14:00", end: "14:45" },
      ],
      slotDurationMinutes: 30,
      timeZone: "Asia/Kolkata",
    });

    expect(slots).toHaveLength(3);
    expect(slots.map((s) => `${s.dateLocal} ${s.startTimeLocal}-${s.endTimeLocal}`)).toEqual([
      "2026-12-07 09:00-09:30",
      "2026-12-07 09:30-10:00",
      "2026-12-09 14:00-14:30",
    ]);
  });

  it("handles DST spring-forward cleanly in America/New_York", () => {
    // 2026-03-08 is US DST spring forward (02:00 jumps to 03:00, so 01:00-04:00 is 2 real hours = 4 slots)
    const slots = expandPattern({
      fromDate: "2026-03-08",
      toDate: "2026-03-08",
      pattern: [{ weekday: "SUN", start: "01:00", end: "04:00" }],
      slotDurationMinutes: 30,
      timeZone: "America/New_York",
    });

    expect(slots).toHaveLength(4);
    expect(slots[0].startTimeLocal).toBe("01:00");
    expect(slots[1].startTimeLocal).toBe("01:30");
    expect(slots[2].startTimeLocal).toBe("03:00");
    expect(slots[3].startTimeLocal).toBe("03:30");
  });

  it("rejects patterns that produce more than 1000 slots with 422", () => {
    expect(() =>
      expandPattern({
        fromDate: "2026-01-01",
        toDate: "2026-12-31",
        pattern: [
          { weekday: "MON", start: "08:00", end: "18:00" },
          { weekday: "TUE", start: "08:00", end: "18:00" },
          { weekday: "WED", start: "08:00", end: "18:00" },
        ],
        slotDurationMinutes: 15,
        timeZone: "Asia/Kolkata",
      })
    ).toThrow(InvalidTransitionError);
  });
});
