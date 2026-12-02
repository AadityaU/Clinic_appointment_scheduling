import { AppointmentStatus, Role } from "@clinic/shared";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { SESSION_COOKIE_NAME, signSessionToken } from "../lib/session";

const {
  mockUserFindUnique,
  mockAppointmentFindUnique,
  mockTransaction,
} = vi.hoisted(() => ({
  mockUserFindUnique: vi.fn(),
  mockAppointmentFindUnique: vi.fn(),
  mockTransaction: vi.fn(),
}));

vi.mock("../db", () => ({
  prisma: {
    user: { findUnique: mockUserFindUnique },
    appointment: { findUnique: mockAppointmentFindUnique },
    $transaction: mockTransaction,
  },
}));

const APPT_ID = "44444444-4444-4444-8444-444444444444";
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

function makeApptRecord(status: AppointmentStatus) {
  return {
    id: APPT_ID,
    providerId: PROV_1,
    patientId: "55555555-5555-4555-8555-555555555555",
    startsAt: new Date("2026-12-12T04:30:00.000Z"),
    endsAt: new Date("2026-12-12T05:00:00.000Z"),
    durationMinutes: 30,
    status,
    cancelReason: null,
    archivedAt: null,
    provider: {
      id: PROV_1,
      displayName: "Dr. Ananya Rao",
      specialty: "Orthopedic Physiotherapy",
    },
    patient: {
      id: "55555555-5555-4555-8555-555555555555",
      fullName: "Rohan Verma",
      phone: "9876543210",
      email: "rohan@example.com",
    },
    supportingProviders: [],
  };
}

describe("Appointment detail & transition routes", () => {
  const app = createApp();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns appointment detail with role-filtered allowedActions", async () => {
    const cookie = await cookieFor("user-fd-1", Role.FRONT_DESK, null);
    mockAppointmentFindUnique.mockResolvedValueOnce(
      makeApptRecord(AppointmentStatus.REQUESTED)
    );

    const res = await request(app)
      .get(`/api/appointments/${APPT_ID}`)
      .set("Cookie", cookie);

    expect(res.status).toBe(200);
    expect(res.body.status).toBe(AppointmentStatus.REQUESTED);
    expect(res.body.allowedActions).toEqual([
      AppointmentStatus.CONFIRMED,
      AppointmentStatus.CANCELLED,
    ]);
  });

  it("rejects GET /api/appointments/:id with 403 for unrelated provider", async () => {
    const cookie = await cookieFor("user-prov-2", Role.PROVIDER, PROV_2);
    mockAppointmentFindUnique.mockResolvedValueOnce(
      makeApptRecord(AppointmentStatus.CONFIRMED)
    );

    const res = await request(app)
      .get(`/api/appointments/${APPT_ID}`)
      .set("Cookie", cookie);

    expect(res.status).toBe(403);
    expect(res.body.error).toBe("FORBIDDEN");
  });

  it("transitions REQUESTED -> CONFIRMED and writes STATUS_CHANGED event", async () => {
    const cookie = await cookieFor("user-fd-1", Role.FRONT_DESK, null);

    const txUpdateMany = vi.fn().mockResolvedValueOnce({ count: 1 });
    const txCreateEvent = vi.fn().mockResolvedValueOnce({ id: "evt-1" });

    mockTransaction.mockImplementationOnce(async (cb) =>
      cb({
        appointment: {
          findUnique: vi.fn().mockResolvedValueOnce({
            id: APPT_ID,
            providerId: PROV_1,
            startsAt: new Date("2026-12-12T04:30:00.000Z"),
            status: AppointmentStatus.REQUESTED,
            archivedAt: null,
          }),
          updateMany: txUpdateMany,
        },
        appointmentEvent: { create: txCreateEvent },
      })
    );

    mockAppointmentFindUnique.mockResolvedValueOnce(
      makeApptRecord(AppointmentStatus.CONFIRMED)
    );

    const res = await request(app)
      .post(`/api/appointments/${APPT_ID}/transition`)
      .set("Cookie", cookie)
      .send({ to: AppointmentStatus.CONFIRMED });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe(AppointmentStatus.CONFIRMED);
    expect(txUpdateMany).toHaveBeenCalledWith({
      where: { id: APPT_ID, status: AppointmentStatus.REQUESTED },
      data: { status: AppointmentStatus.CONFIRMED },
    });
    expect(txCreateEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          appointmentId: APPT_ID,
          type: "STATUS_CHANGED",
          fromStatus: AppointmentStatus.REQUESTED,
          toStatus: AppointmentStatus.CONFIRMED,
        }),
      })
    );
  });

  it("returns 422 with explanation on illegal state transition", async () => {
    const cookie = await cookieFor("user-prov-1", Role.PROVIDER, PROV_1);

    mockTransaction.mockImplementationOnce(async (cb) =>
      cb({
        appointment: {
          findUnique: vi.fn().mockResolvedValueOnce({
            id: APPT_ID,
            providerId: PROV_1,
            startsAt: new Date("2026-12-12T04:30:00.000Z"),
            status: AppointmentStatus.REQUESTED,
            archivedAt: null,
          }),
        },
      })
    );

    const res = await request(app)
      .post(`/api/appointments/${APPT_ID}/transition`)
      .set("Cookie", cookie)
      .send({ to: AppointmentStatus.COMPLETED });

    expect(res.status).toBe(422);
    expect(res.body).toEqual({
      error: "INVALID_TRANSITION",
      message:
        "Cannot move from Requested to Completed: it must be Confirmed and Checked In first",
    });
  });

  it("returns 409 when concurrent update already changed the status", async () => {
    const cookie = await cookieFor("user-fd-1", Role.FRONT_DESK, null);

    mockTransaction.mockImplementationOnce(async (cb) =>
      cb({
        appointment: {
          findUnique: vi.fn().mockResolvedValueOnce({
            id: APPT_ID,
            providerId: PROV_1,
            startsAt: new Date("2026-12-12T04:30:00.000Z"),
            status: AppointmentStatus.REQUESTED,
            archivedAt: null,
          }),
          updateMany: vi.fn().mockResolvedValueOnce({ count: 0 }),
        },
      })
    );

    const res = await request(app)
      .post(`/api/appointments/${APPT_ID}/transition`)
      .set("Cookie", cookie)
      .send({ to: AppointmentStatus.CONFIRMED });

    expect(res.status).toBe(409);
    expect(res.body).toEqual({
      error: "CONFLICT",
      message: "status changed by someone else, refresh",
    });
  });
});
