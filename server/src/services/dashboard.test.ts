import { AppointmentStatus, Role, type AuthUser } from "@clinic/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getClinicWeekBounds, getLastNWeekBuckets } from "../lib/clinicTime";
import { getDashboard } from "./dashboard";

const {
  mockAppointmentCount,
  mockAppointmentGroupBy,
  mockProviderFindMany,
  mockQueryRaw,
} = vi.hoisted(() => ({
  mockAppointmentCount: vi.fn(),
  mockAppointmentGroupBy: vi.fn(),
  mockProviderFindMany: vi.fn(),
  mockQueryRaw: vi.fn(),
}));

vi.mock("../db", () => ({
  prisma: {
    appointment: {
      count: mockAppointmentCount,
      groupBy: mockAppointmentGroupBy,
    },
    provider: {
      findMany: mockProviderFindMany,
    },
    $queryRaw: mockQueryRaw,
  },
}));

describe("Dashboard helpers and aggregates", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("computes Monday-starting week boundaries in CLINIC_TZ", () => {
    // 2026-12-07 is Monday in IST. Sunday 2026-12-06 23:30 IST = 2026-12-06 18:00 UTC.
    const sundayNightIst = new Date("2026-12-06T18:00:00.000Z");
    const sunBounds = getClinicWeekBounds(sundayNightIst, "Asia/Kolkata");
    expect(sunBounds.weekStartStr).toBe("2026-11-30");
    expect(sunBounds.weekStart.toISOString()).toBe("2026-11-29T18:30:00.000Z");

    // 2026-12-07 00:15 IST = 2026-12-06 18:45 UTC (still Sunday in UTC, Monday in IST)
    const mondayEarlyIst = new Date("2026-12-06T18:45:00.000Z");
    const monBounds = getClinicWeekBounds(mondayEarlyIst, "Asia/Kolkata");
    expect(monBounds.weekStartStr).toBe("2026-12-07");
  });

  it("returns 8 chronological Monday buckets ending on the current week", () => {
    const now = new Date("2026-12-02T06:00:00.000Z"); // Wed 2026-12-02 IST
    const { buckets } = getLastNWeekBuckets(now, 8, "Asia/Kolkata");
    expect(buckets).toHaveLength(8);
    expect(buckets[0].weekStart).toBe("2026-10-12");
    expect(buckets[7].weekStart).toBe("2026-11-30");
  });

  it("computes tiles, breakdowns, and 8-week no-show rates (null when denominator is 0)", async () => {
    const frontDesk: AuthUser = {
      id: "user-fd-1",
      name: "Priya Sharma",
      role: Role.FRONT_DESK,
      providerId: null,
    };

    mockAppointmentCount
      .mockResolvedValueOnce(12) // appointmentsToday
      .mockResolvedValueOnce(3) // checkedInNow
      .mockResolvedValueOnce(1) // noShowsThisWeek
      .mockResolvedValueOnce(8); // confirmedUpcoming

    mockAppointmentGroupBy
      .mockResolvedValueOnce([
        { status: AppointmentStatus.COMPLETED, _count: { _all: 20 } },
        { status: AppointmentStatus.NO_SHOW, _count: { _all: 4 } },
      ])
      .mockResolvedValueOnce([{ providerId: "prov-1", _count: { _all: 15 } }]);

    mockProviderFindMany.mockResolvedValueOnce([
      { id: "prov-1", displayName: "Dr. Ananya Rao" },
      { id: "prov-2", displayName: "Dr. Vikram Mehta" },
    ]);

    mockQueryRaw.mockResolvedValueOnce([
      { week_start: "2026-11-23", no_show_count: 2, total_relevant: 10 },
      { week_start: "2026-11-30", no_show_count: 1, total_relevant: 4 },
    ]);

    const res = await getDashboard(
      frontDesk,
      new Date("2026-12-02T06:00:00.000Z")
    );

    expect(res.tiles).toEqual({
      appointmentsToday: 12,
      checkedInNow: 3,
      noShowsThisWeek: 1,
      confirmedUpcoming: 8,
    });
    expect(res.byProvider).toEqual([
      { providerId: "prov-1", providerName: "Dr. Ananya Rao", count: 15 },
      { providerId: "prov-2", providerName: "Dr. Vikram Mehta", count: 0 },
    ]);
    expect(res.weeklyNoShowRate).toHaveLength(8);
    expect(res.weeklyNoShowRate[5].rate).toBeNull(); // no rows -> denominator 0
    expect(res.weeklyNoShowRate[6].rate).toBeCloseTo(0.2); // 2/10
    expect(res.weeklyNoShowRate[7].rate).toBeCloseTo(0.25); // 1/4
  });

  it("scopes dashboard counts and provider query for a logged-in provider", async () => {
    const providerActor: AuthUser = {
      id: "user-prov-1",
      name: "Dr. Ananya Rao",
      role: Role.PROVIDER,
      providerId: "11111111-1111-4111-8111-111111111111",
    };

    mockAppointmentCount.mockResolvedValue(0);
    mockAppointmentGroupBy.mockResolvedValue([]);
    mockProviderFindMany.mockResolvedValue([
      { id: providerActor.providerId, displayName: "Dr. Ananya Rao" },
    ]);
    mockQueryRaw.mockResolvedValue([]);

    await getDashboard(providerActor, new Date("2026-12-02T06:00:00.000Z"));

    expect(mockAppointmentCount.mock.calls[0][0].where).toMatchObject({
      providerId: providerActor.providerId,
    });
    expect(mockProviderFindMany.mock.calls[0][0].where).toMatchObject({
      id: providerActor.providerId,
    });
  });
});
