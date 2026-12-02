import { AppointmentStatus } from "@clinic/shared";
import { describe, expect, it } from "vitest";
import { InvalidTransitionError } from "../middleware/errors";
import {
  allowedNextStatuses,
  assertTransition,
} from "./appointmentStateMachine";

// 15:00 Asia/Kolkata = 09:30 UTC
const startsAt = new Date("2026-12-12T09:30:00.000Z");
const beforeStart = new Date("2026-12-12T08:40:00.000Z"); // 14:10 IST
const afterStart = new Date("2026-12-12T09:35:00.000Z"); // 15:05 IST

const ALL_STATUSES = Object.values(AppointmentStatus);

const VALID_UNCONDITIONAL_PAIRS = new Set<string>([
  "OPEN->REQUESTED",
  "REQUESTED->CONFIRMED",
  "REQUESTED->CANCELLED",
  "CONFIRMED->CHECKED_IN",
  "CONFIRMED->CANCELLED",
  "CHECKED_IN->COMPLETED",
]);

describe("appointmentStateMachine", () => {
  describe("exhaustive (from, to) matrix", () => {
    for (const from of ALL_STATUSES) {
      for (const to of ALL_STATUSES) {
        const key = `${from}->${to}`;
        if (VALID_UNCONDITIONAL_PAIRS.has(key)) {
          it(`allows ${key} with valid context`, () => {
            expect(() =>
              assertTransition(from, to, {
                now: afterStart,
                startsAt,
                cancelReason: "Patient requested reschedule",
              })
            ).not.toThrow();
          });
        } else if (key === "CONFIRMED->NO_SHOW") {
          it("allows CONFIRMED->NO_SHOW when now >= startsAt", () => {
            expect(() =>
              assertTransition(from, to, { now: startsAt, startsAt })
            ).not.toThrow();
            expect(() =>
              assertTransition(from, to, { now: afterStart, startsAt })
            ).not.toThrow();
          });
        } else {
          it(`rejects ${key} with InvalidTransitionError`, () => {
            expect(() =>
              assertTransition(from, to, {
                now: afterStart,
                startsAt,
                cancelReason: "Reason",
              })
            ).toThrow(InvalidTransitionError);
          });
        }
      }
    }
  });

  describe("specific error messages", () => {
    it("explains time requirement when marking No Show before start time", () => {
      expect(() =>
        assertTransition(
          AppointmentStatus.CONFIRMED,
          AppointmentStatus.NO_SHOW,
          { now: beforeStart, startsAt }
        )
      ).toThrow(
        "Cannot mark No Show: the appointment starts at 15:00 and it is only 14:10"
      );
    });

    it("explains that checked-in appointments cannot be cancelled", () => {
      expect(() =>
        assertTransition(
          AppointmentStatus.CHECKED_IN,
          AppointmentStatus.CANCELLED,
          { now: afterStart, startsAt, cancelReason: "Changed mind" }
        )
      ).toThrow("Cannot cancel: the patient has already checked in");
    });

    it("explains intermediate steps for Requested -> Completed", () => {
      expect(() =>
        assertTransition(
          AppointmentStatus.REQUESTED,
          AppointmentStatus.COMPLETED,
          { now: afterStart, startsAt }
        )
      ).toThrow(
        "Cannot move from Requested to Completed: it must be Confirmed and Checked In first"
      );
    });

    it("rejects cancellation with missing, empty, or whitespace-only reason", () => {
      for (const reason of [undefined, null, "", "   \t\n "]) {
        expect(() =>
          assertTransition(
            AppointmentStatus.REQUESTED,
            AppointmentStatus.CANCELLED,
            { now: beforeStart, startsAt, cancelReason: reason }
          )
        ).toThrow("Cancellation requires a non-empty reason");
      }
    });
  });

  describe("allowedNextStatuses", () => {
    it("returns [CONFIRMED, CANCELLED] for REQUESTED", () => {
      expect(
        allowedNextStatuses(
          { status: AppointmentStatus.REQUESTED, startsAt },
          beforeStart
        )
      ).toEqual([AppointmentStatus.CONFIRMED, AppointmentStatus.CANCELLED]);
    });

    it("excludes NO_SHOW before start time and includes it at/after start time for CONFIRMED", () => {
      expect(
        allowedNextStatuses(
          { status: AppointmentStatus.CONFIRMED, startsAt },
          beforeStart
        )
      ).toEqual([AppointmentStatus.CHECKED_IN, AppointmentStatus.CANCELLED]);

      expect(
        allowedNextStatuses(
          { status: AppointmentStatus.CONFIRMED, startsAt },
          afterStart
        )
      ).toEqual([
        AppointmentStatus.CHECKED_IN,
        AppointmentStatus.NO_SHOW,
        AppointmentStatus.CANCELLED,
      ]);
    });

    it("returns [] for terminal statuses", () => {
      for (const status of [
        AppointmentStatus.COMPLETED,
        AppointmentStatus.NO_SHOW,
        AppointmentStatus.CANCELLED,
      ]) {
        expect(allowedNextStatuses({ status, startsAt }, afterStart)).toEqual(
          []
        );
      }
    });
  });
});
