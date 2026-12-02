import { AppointmentStatus, Role } from "@clinic/shared";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { SESSION_COOKIE_NAME, signSessionToken } from "../lib/session";

const {
  mockUserFindUnique,
  mockAppointmentFindUnique,
  mockAppointmentFindMany,
  mockAppointmentCount,
  mockProviderFindUnique,
  mockSupportFindUnique,
  mockTransaction,
} = vi.hoisted(() => ({
  mockUserFindUnique: vi.fn(),
  mockAppointmentFindUnique: vi.fn(),
  mockAppointmentFindMany: vi.fn(),
  mockAppointmentCount: vi.fn(),
  mockProviderFindUnique: vi.fn(),
  mockSupportFindUnique: vi.fn(),
  mockTransaction: vi.fn(),
}));

vi.mock("../db", () => ({
  prisma: {
    user: { findUnique: mockUserFindUnique },
    appointment: {
      findUnique: mockAppointmentFindUnique,
      findMany: mockAppointmentFindMany,
      count: mockAppointmentCount,
    },
    provider: { findUnique: mockProviderFindUnique },
    appointmentSupportingProvider: { findUnique: mockSupportFindUnique },
    $transaction: mockTransaction,
  },
}));

const APPT_ID = "44444444-4444-4444-8444-444444444444";
const PROV_1 = "11111111-1111-4111-8111-111111111111";
const PROV_2 = "22222222-2222-4222-8222-222222222222";
const PROV_3 = "33333333-3333-4333-8333-333333333333";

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

describe("Care team & /api/me/appointments routes", () => {
  const app = createApp();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("adds a supporting provider and writes SUPPORT_ADDED event", async () => {
    const cookie = await cookieFor("user-prov-1", Role.PROVIDER, PROV_1);

    mockAppointmentFindUnique.mockResolvedValueOnce({
      id: APPT_ID,
      providerId: PROV_1,
      archivedAt: null,
    });
    mockProviderFindUnique.mockResolvedValueOnce({
      id: PROV_2,
      displayName: "Dr. Vikram Mehta",
      specialty: "Sports Rehabilitation",
      active: true,
    });
    mockSupportFindUnique.mockResolvedValueOnce(null);

    const addedAt = new Date("2026-12-12T05:00:00.000Z");
    const txCreateSupport = vi.fn().mockResolvedValueOnce({
      appointmentId: APPT_ID,
      providerId: PROV_2,
      addedAt,
    });
    const txCreateEvent = vi.fn().mockResolvedValueOnce({ id: "evt-sup-1" });

    mockTransaction.mockImplementationOnce(async (cb) =>
      cb({
        appointmentSupportingProvider: { create: txCreateSupport },
        appointmentEvent: { create: txCreateEvent },
      })
    );

    const res = await request(app)
      .post(`/api/appointments/${APPT_ID}/supporting`)
      .set("Cookie", cookie)
      .send({ providerId: PROV_2 });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      providerId: PROV_2,
      displayName: "Dr. Vikram Mehta",
    });
    expect(txCreateEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          type: "SUPPORT_ADDED",
          payload: { providerId: PROV_2, providerName: "Dr. Vikram Mehta" },
        }),
      })
    );
  });

  it("rejects adding the scheduling provider as a supporting provider (422)", async () => {
    const cookie = await cookieFor("user-fd-1", Role.FRONT_DESK, null);

    mockAppointmentFindUnique.mockResolvedValueOnce({
      id: APPT_ID,
      providerId: PROV_1,
      archivedAt: null,
    });

    const res = await request(app)
      .post(`/api/appointments/${APPT_ID}/supporting`)
      .set("Cookie", cookie)
      .send({ providerId: PROV_1 });

    expect(res.status).toBe(422);
    expect(res.body.error).toBe("INVALID_TRANSITION");
  });

  it("rejects care-team changes by unrelated providers (403)", async () => {
    const cookie = await cookieFor("user-prov-3", Role.PROVIDER, PROV_3);

    mockAppointmentFindUnique.mockResolvedValueOnce({
      id: APPT_ID,
      providerId: PROV_1,
      archivedAt: null,
    });

    const res = await request(app)
      .post(`/api/appointments/${APPT_ID}/supporting`)
      .set("Cookie", cookie)
      .send({ providerId: PROV_2 });

    expect(res.status).toBe(403);
    expect(res.body.error).toBe("FORBIDDEN");
  });

  it("removes supporting provider join row and writes SUPPORT_REMOVED event", async () => {
    const cookie = await cookieFor("user-fd-1", Role.FRONT_DESK, null);

    mockAppointmentFindUnique.mockResolvedValueOnce({
      id: APPT_ID,
      providerId: PROV_1,
    });
    mockSupportFindUnique.mockResolvedValueOnce({
      appointmentId: APPT_ID,
      providerId: PROV_2,
      provider: { displayName: "Dr. Vikram Mehta" },
    });

    const txDeleteSupport = vi.fn().mockResolvedValueOnce({});
    const txCreateEvent = vi.fn().mockResolvedValueOnce({ id: "evt-sup-2" });

    mockTransaction.mockImplementationOnce(async (cb) =>
      cb({
        appointmentSupportingProvider: { delete: txDeleteSupport },
        appointmentEvent: { create: txCreateEvent },
      })
    );

    const res = await request(app)
      .delete(`/api/appointments/${APPT_ID}/supporting/${PROV_2}`)
      .set("Cookie", cookie);

    expect(res.status).toBe(204);
    expect(txDeleteSupport).toHaveBeenCalledTimes(1);
    expect(txCreateEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          type: "SUPPORT_REMOVED",
          payload: { providerId: PROV_2, providerName: "Dr. Vikram Mehta" },
        }),
      })
    );
  });

  it("returns unified provider appointment list with myRole via single query", async () => {
    const cookie = await cookieFor("user-prov-1", Role.PROVIDER, PROV_1);

    mockTransaction.mockResolvedValueOnce([
      [
        {
          id: APPT_ID,
          providerId: PROV_1,
          patientId: "pat-1",
          startsAt: new Date("2026-12-12T04:30:00.000Z"),
          endsAt: new Date("2026-12-12T05:00:00.000Z"),
          durationMinutes: 30,
          status: AppointmentStatus.CONFIRMED,
          provider: { displayName: "Dr. Ananya Rao" },
          patient: { fullName: "Rohan Verma" },
        },
        {
          id: "77777777-7777-4777-8777-777777777777",
          providerId: PROV_2,
          patientId: "pat-2",
          startsAt: new Date("2026-12-12T06:00:00.000Z"),
          endsAt: new Date("2026-12-12T06:30:00.000Z"),
          durationMinutes: 30,
          status: AppointmentStatus.CHECKED_IN,
          provider: { displayName: "Dr. Vikram Mehta" },
          patient: { fullName: "Meera Nair" },
        },
      ],
      2,
    ]);

    const res = await request(app)
      .get("/api/me/appointments?page=1&pageSize=20")
      .set("Cookie", cookie);

    expect(res.status).toBe(200);
    expect(res.body.total).toBe(2);
    expect(res.body.items[0].myRole).toBe("SCHEDULING");
    expect(res.body.items[1].myRole).toBe("SUPPORTING");
  });

  it("rejects GET /api/me/appointments for front desk (403)", async () => {
    const cookie = await cookieFor("user-fd-1", Role.FRONT_DESK, null);

    const res = await request(app)
      .get("/api/me/appointments")
      .set("Cookie", cookie);

    expect(res.status).toBe(403);
    expect(res.body.error).toBe("FORBIDDEN");
  });
});
