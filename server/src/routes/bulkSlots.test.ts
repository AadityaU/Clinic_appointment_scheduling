import { AppointmentStatus, Role } from "@clinic/shared";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { SESSION_COOKIE_NAME, signSessionToken } from "../lib/session";

const {
  mockUserFindUnique,
  mockProviderFindUnique,
  mockAppointmentFindMany,
  mockTransaction,
} = vi.hoisted(() => ({
  mockUserFindUnique: vi.fn(),
  mockProviderFindUnique: vi.fn(),
  mockAppointmentFindMany: vi.fn(),
  mockTransaction: vi.fn(),
}));

vi.mock("../db", () => ({
  prisma: {
    user: { findUnique: mockUserFindUnique },
    provider: { findUnique: mockProviderFindUnique },
    appointment: { findMany: mockAppointmentFindMany },
    $transaction: mockTransaction,
  },
}));

const PROV_1 = "11111111-1111-4111-8111-111111111111";
const PROV_2 = "22222222-2222-4222-8222-222222222222";

async function cookieFor(userId: string, role: Role, providerId: string | null) {
  mockUserFindUnique.mockResolvedValueOnce({
    id: userId,
    name: role === Role.FRONT_DESK ? "Priya Sharma" : "Dr. Ananya Rao",
    role,
    provider: providerId ? { id: providerId } : null,
  });
  const token = await signSessionToken({ userId, role });
  return `${SESSION_COOKIE_NAME}=${token}`;
}

describe("Bulk slot generation & CSV export routes", () => {
  const app = createApp();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects POST /api/slots/bulk for providers (403)", async () => {
    const cookie = await cookieFor("user-prov-1", Role.PROVIDER, PROV_1);

    const res = await request(app)
      .post("/api/slots/bulk")
      .set("Cookie", cookie)
      .send({
        providerId: PROV_1,
        fromDate: "2026-12-07",
        toDate: "2026-12-07",
        pattern: [{ weekday: "MON", start: "09:00", end: "10:00" }],
        slotDurationMinutes: 30,
      });

    expect(res.status).toBe(403);
    expect(res.body.error).toBe("FORBIDDEN");
  });

  it("creates non-conflicting slots and reports skipped collisions", async () => {
    const cookie = await cookieFor("user-fd-1", Role.FRONT_DESK, null);

    mockProviderFindUnique.mockResolvedValueOnce({
      id: PROV_1,
      displayName: "Dr. Ananya Rao",
      active: true,
    });

    // Existing booking 09:00-09:30 IST = 03:30-04:00 UTC on 2026-12-07
    mockAppointmentFindMany.mockResolvedValueOnce([
      {
        id: "existing-1",
        startsAt: new Date("2026-12-07T03:30:00.000Z"),
        endsAt: new Date("2026-12-07T04:00:00.000Z"),
        status: AppointmentStatus.CONFIRMED,
      },
    ]);

    const txCreateManyAppts = vi.fn().mockResolvedValueOnce({ count: 1 });
    const txCreateManyEvents = vi.fn().mockResolvedValueOnce({ count: 1 });

    mockTransaction.mockImplementationOnce(async (cb) =>
      cb({
        appointment: { createMany: txCreateManyAppts },
        appointmentEvent: { createMany: txCreateManyEvents },
      })
    );

    const res = await request(app)
      .post("/api/slots/bulk")
      .set("Cookie", cookie)
      .send({
        providerId: PROV_1,
        fromDate: "2026-12-07",
        toDate: "2026-12-07",
        pattern: [{ weekday: "MON", start: "09:00", end: "10:00" }],
        slotDurationMinutes: 30,
      });

    expect(res.status).toBe(201);
    expect(res.body.created).toHaveLength(1);
    expect(res.body.created[0].startTimeLocal).toBe("09:30");
    expect(res.body.skipped).toHaveLength(1);
    expect(res.body.skipped[0]).toMatchObject({
      startTimeLocal: "09:00",
      conflictingAppointmentId: "existing-1",
    });
  });

  it("rejects GET /api/schedule/export when provider requests another providerId (403)", async () => {
    const cookie = await cookieFor("user-prov-1", Role.PROVIDER, PROV_1);

    const res = await request(app)
      .get(`/api/schedule/export?date=2026-12-07&providerId=${PROV_2}`)
      .set("Cookie", cookie);

    expect(res.status).toBe(403);
    expect(res.body.error).toBe("FORBIDDEN");
  });

  it("exports schedule CSV with proper escaping and Content-Disposition", async () => {
    const cookie = await cookieFor("user-fd-1", Role.FRONT_DESK, null);

    mockAppointmentFindMany.mockResolvedValueOnce([
      {
        startsAt: new Date("2026-12-07T03:30:00.000Z"),
        endsAt: new Date("2026-12-07T04:00:00.000Z"),
        durationMinutes: 30,
        status: AppointmentStatus.CONFIRMED,
        provider: { displayName: 'Dr. "Ananya", Rao' },
        patient: { fullName: "Verma, Rohan" },
        supportingProviders: [
          { provider: { displayName: "Dr. Vikram Mehta" } },
        ],
      },
    ]);

    const res = await request(app)
      .get("/api/schedule/export?date=2026-12-07")
      .set("Cookie", cookie);

    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("text/csv");
    expect(res.headers["content-disposition"]).toBe(
      'attachment; filename="schedule-2026-12-07.csv"'
    );
    expect(res.text).toBe(
      'time,provider,patient,status,duration,supporting providers\n' +
        '09:00-09:30,"Dr. ""Ananya"", Rao","Verma, Rohan",CONFIRMED,30 min,Dr. Vikram Mehta\n'
    );
  });
});
