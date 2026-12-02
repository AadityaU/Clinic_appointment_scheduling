import { AppointmentStatus, Role, type AuthUser } from "@clinic/shared";
import { describe, expect, it } from "vitest";
import { ForbiddenError } from "../middleware/errors";
import {
  assertPolicy,
  canArchiveSlot,
  canCreateSlotFor,
  canEditNote,
  canEditSlot,
  canManageCareTeam,
  canReassign,
  canTransition,
  canViewAppointment,
  canWriteNote,
} from "./policy";

const frontDesk: AuthUser = {
  id: "user-fd-1",
  name: "Priya Sharma",
  role: Role.FRONT_DESK,
  providerId: null,
};

const schedulingProvider: AuthUser = {
  id: "user-prov-1",
  name: "Dr. Ananya Rao",
  role: Role.PROVIDER,
  providerId: "prov-1",
};

const supportingProvider: AuthUser = {
  id: "user-prov-2",
  name: "Dr. Vikram Mehta",
  role: Role.PROVIDER,
  providerId: "prov-2",
};

const unrelatedProvider: AuthUser = {
  id: "user-prov-3",
  name: "Dr. Neha Kapoor",
  role: Role.PROVIDER,
  providerId: "prov-3",
};

const unlinkedProvider: AuthUser = {
  id: "user-prov-4",
  name: "Unlinked Provider",
  role: Role.PROVIDER,
  providerId: null,
};

const appt = { providerId: "prov-1" };
const supportingIds = ["prov-2"];

describe("Permission policy", () => {
  describe("slot management (create / edit / archive)", () => {
    it("allows front desk for any provider", () => {
      expect(canCreateSlotFor(frontDesk, "prov-1")).toBe(true);
      expect(canCreateSlotFor(frontDesk, "prov-2")).toBe(true);
      expect(canEditSlot(frontDesk, appt)).toBe(true);
      expect(canArchiveSlot(frontDesk, appt)).toBe(true);
    });

    it("allows a provider only for their own providerId", () => {
      expect(canCreateSlotFor(schedulingProvider, "prov-1")).toBe(true);
      expect(canCreateSlotFor(schedulingProvider, "prov-2")).toBe(false);
      expect(canEditSlot(schedulingProvider, appt)).toBe(true);
      expect(canArchiveSlot(schedulingProvider, appt)).toBe(true);

      expect(canEditSlot(unrelatedProvider, appt)).toBe(false);
      expect(canArchiveSlot(unrelatedProvider, appt)).toBe(false);
      expect(canCreateSlotFor(unlinkedProvider, "prov-1")).toBe(false);
    });
  });

  describe("canViewAppointment", () => {
    it("allows front desk, scheduling provider, and supporting provider", () => {
      expect(canViewAppointment(frontDesk, appt, supportingIds)).toBe(true);
      expect(canViewAppointment(schedulingProvider, appt, supportingIds)).toBe(true);
      expect(canViewAppointment(supportingProvider, appt, supportingIds)).toBe(true);
    });

    it("denies unrelated and unlinked providers", () => {
      expect(canViewAppointment(unrelatedProvider, appt, supportingIds)).toBe(false);
      expect(canViewAppointment(unlinkedProvider, appt, supportingIds)).toBe(false);
    });
  });

  describe("canTransition", () => {
    it("allows front desk to confirm or cancel any appointment, and denies clinical transitions", () => {
      expect(canTransition(frontDesk, appt, AppointmentStatus.CONFIRMED)).toBe(true);
      expect(canTransition(frontDesk, appt, AppointmentStatus.CANCELLED)).toBe(true);
      expect(canTransition(frontDesk, appt, AppointmentStatus.CHECKED_IN)).toBe(false);
      expect(canTransition(frontDesk, appt, AppointmentStatus.COMPLETED)).toBe(false);
      expect(canTransition(frontDesk, appt, AppointmentStatus.NO_SHOW)).toBe(false);
    });

    it("allows scheduling provider to check in, complete, mark no-show, or cancel own appointment", () => {
      expect(canTransition(schedulingProvider, appt, AppointmentStatus.CHECKED_IN)).toBe(true);
      expect(canTransition(schedulingProvider, appt, AppointmentStatus.COMPLETED)).toBe(true);
      expect(canTransition(schedulingProvider, appt, AppointmentStatus.NO_SHOW)).toBe(true);
      expect(canTransition(schedulingProvider, appt, AppointmentStatus.CANCELLED)).toBe(true);
      expect(canTransition(schedulingProvider, appt, AppointmentStatus.CONFIRMED)).toBe(false);
    });

    it("denies all transitions for supporting and unrelated providers", () => {
      for (const status of Object.values(AppointmentStatus)) {
        expect(canTransition(supportingProvider, appt, status)).toBe(false);
        expect(canTransition(unrelatedProvider, appt, status)).toBe(false);
      }
    });
  });

  describe("canReassign", () => {
    it("allows front desk only", () => {
      expect(canReassign(frontDesk)).toBe(true);
      expect(canReassign(schedulingProvider)).toBe(false);
      expect(canReassign(supportingProvider)).toBe(false);
      expect(canReassign(unrelatedProvider)).toBe(false);
    });
  });

  describe("canManageCareTeam", () => {
    it("allows front desk and scheduling provider only", () => {
      expect(canManageCareTeam(frontDesk, appt)).toBe(true);
      expect(canManageCareTeam(schedulingProvider, appt)).toBe(true);
      expect(canManageCareTeam(supportingProvider, appt)).toBe(false);
      expect(canManageCareTeam(unrelatedProvider, appt)).toBe(false);
    });
  });

  describe("canWriteNote", () => {
    it("allows scheduling and supporting providers only", () => {
      expect(canWriteNote(schedulingProvider, appt, supportingIds)).toBe(true);
      expect(canWriteNote(supportingProvider, appt, supportingIds)).toBe(true);
      expect(canWriteNote(frontDesk, appt, supportingIds)).toBe(false);
      expect(canWriteNote(unrelatedProvider, appt, supportingIds)).toBe(false);
    });
  });

  describe("canEditNote", () => {
    it("allows only the note author", () => {
      const note = { authorUserId: schedulingProvider.id };
      expect(canEditNote(schedulingProvider, note)).toBe(true);
      expect(canEditNote(supportingProvider, note)).toBe(false);
      expect(canEditNote(frontDesk, note)).toBe(false);
    });
  });

  describe("assertPolicy", () => {
    it("throws ForbiddenError when allowed is false", () => {
      expect(() => assertPolicy(true, "denied")).not.toThrow();
      expect(() => assertPolicy(false, "Providers cannot reassign")).toThrow(ForbiddenError);
      expect(() => assertPolicy(false, "Providers cannot reassign")).toThrow(
        "Providers cannot reassign"
      );
    });
  });
});
