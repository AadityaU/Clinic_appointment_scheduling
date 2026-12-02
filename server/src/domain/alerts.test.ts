import { AppointmentStatus } from "@clinic/shared";
import { describe, expect, it } from "vitest";
import { isAlertVisible } from "./alerts";

const startsAt = new Date("2026-12-12T10:00:00.000Z");
const hoursBefore = (h: number) =>
  new Date(startsAt.getTime() - h * 60 * 60 * 1000);
const minsBefore = (m: number) =>
  new Date(startsAt.getTime() - m * 60 * 1000);

describe("isAlertVisible", () => {
  const requested = {
    status: AppointmentStatus.REQUESTED,
    archivedAt: null,
    startsAt,
  };

  it("is not shown 25h out, and shown 23h out", () => {
    expect(isAlertVisible(requested, [], hoursBefore(25))).toBe(false);
    expect(isAlertVisible(requested, [], hoursBefore(23))).toBe(true);
  });

  it("hides after dismissal at 5h out (still hidden at 3h), then reappears at 59min out", () => {
    const dismissals = [{ dismissedAt: hoursBefore(5) }];
    expect(isAlertVisible(requested, dismissals, hoursBefore(3))).toBe(false);
    expect(isAlertVisible(requested, dismissals, minsBefore(59))).toBe(true);
  });

  it("stays dismissed if dismissed inside the final hour", () => {
    const dismissals = [
      { dismissedAt: hoursBefore(5) },
      { dismissedAt: minsBefore(40) },
    ];
    expect(isAlertVisible(requested, dismissals, minsBefore(20))).toBe(false);
  });

  it("disappears once confirmed or past start time or archived", () => {
    expect(
      isAlertVisible(
        { ...requested, status: AppointmentStatus.CONFIRMED },
        [],
        hoursBefore(2)
      )
    ).toBe(false);

    expect(isAlertVisible(requested, [], startsAt)).toBe(false);
    expect(isAlertVisible(requested, [], minsBefore(-10))).toBe(false);

    expect(
      isAlertVisible(
        { ...requested, archivedAt: hoursBefore(10) },
        [],
        hoursBefore(2)
      )
    ).toBe(false);
  });
});
