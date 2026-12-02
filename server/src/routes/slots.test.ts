import { AppointmentStatus, Role } from "@clinic/shared";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { SESSION_COOKIE_NAME, signSessionToken } from "../lib/session";

const {
  mockUserFindUnique,
  mockProviderFindUnique,
  mockAppointmentFindFirst,
  mockAppointmentFindUnique,
  mockTransaction,
} = vi.hoisted(() => ({
  mockUserFindUnique: vi.fn(),
  mockProviderFindUnique: vi.fn(),
  mockAppointmentFindFirst: vi.fn(),
  mockAppointmentFindUnique: vi.fn(),
  mockTransaction: vi.fn(),
}));

vi.mock("../db", () => ({
  prisma: {
    user: { findUnique: mockUserFindUnique },
    provider: { findUnique: mockProviderFindUnique },
    appointment: {
      findFirst: mockAppointmentFindFirst,
      findUnique: mockAppointmentFindUnique,
    },
    $transaction: mockTransaction,
  },
}));

const PROVIDER_1_ID = "11111111-1111-4111-8111-111111111111";
const PROVIDER_2_ID = "22222222-2222-4222-8222-222222222222";
const SLOT_1_ID = "33333333-3333-4333-8333-333333333333";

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

describe("Slots & schedule routes", () => {
  const app = createApp();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects with 403 when a provider tries to create a slot for another provider", async () => {
    const cookie = await cookieFor("user-prov-1", Role.PROVIDER, PROVIDER_1_ID);

    const res = await request(app)
      .post("/api/slots")
      .set("Cookie", cookie)
      .send({
        providerId: PROVIDER_2_ID,
        date: "2026-12-12",
        startTime: "10:00",
        durationMinutes: 30,
      });

    expect(res.status).toBe(403);
    expect(res.body.error).toBe("FORBIDDEN");
  });

  it("returns 409 with friendly message when slot overlaps an existing booking", async () => {
    const cookie = await cookieFor("user-fd-1", Role.FRONT_DESK, null);

    mockProviderFindUnique.mockResolvedValueOnce({
      id: PROVIDER_1_ID,
      displayName: "Dr. Ananya Rao",
      active: true,
    });
    mockAppointmentFindFirst.mockResolvedValueOnce({ id: "existing-slot" });

    const res = await request(app)
      .post("/api/slots")
      .set("Cookie", cookie)
      .send({
        providerId: PROVIDER_1_ID,
        date: "2026-12-12",
        startTime: "10:00",
        durationMinutes: 30,
      });

    expect(res.status).toBe(409);
    expect(res.body).toEqual({
      error: "CONFLICT",
      message: "Dr. Ananya Rao already has a slot overlapping 10:00–10:30 on 12 Dec",
    });
  });

  it("maps Postgres 23P01 exclusion constraint error to 409 ConflictError", async () => {
    const cookie = await cookieFor("user-fd-1", Role.FRONT_DESK, null);

    mockProviderFindUnique.mockResolvedValueOnce({
      id: PROVIDER_1_ID,
      displayName: "Dr. Ananya Rao",
      active: true,
    });
    mockAppointmentFindFirst.mockResolvedValueOnce(null);
    mockTransaction.mockRejectedValueOnce({
      code: "23P01",
      message: "conflicting key value violates exclusion constraint appointments_no_overlap_excl",
    });

    const res = await request(app)
      .post("/api/slots")
      .set("Cookie", cookie)
      .send({
        providerId: PROVIDER_1_ID,
        date: "2026-12-12",
        startTime: "10:00",
        durationMinutes: 30,
      });

    expect(res.status).toBe(409);
    expect(res.body.error).toBe("CONFLICT");
    expect(res.body.message).toContain("Dr. Ananya Rao already has a slot overlapping");
  });

  it("returns 409 when editing a slot that is no longer OPEN", async () => {
    const cookie = await cookieFor("user-fd-1", Role.FRONT_DESK, null);

    mockAppointmentFindUnique.mockResolvedValueOnce({
      id: SLOT_1_ID,
      providerId: PROVIDER_1_ID,
      status: AppointmentStatus.REQUESTED,
      archivedAt: null,
      startsAt: new Date("2026-12-12T04:30:00.000Z"),
      endsAt: new Date("2026-12-12T05:00:00.000Z"),
      durationMinutes: 30,
      provider: { id: PROVIDER_1_ID, displayName: "Dr. Ananya Rao" },
    });

    const res = await request(app)
      .patch(`/api/slots/${SLOT_1_ID}`)
      .set("Cookie", cookie)
      .send({ durationMinutes: 45 });

    expect(res.status).toBe(409);
    expect(res.body.error).toBe("CONFLICT");
    expect(res.body.message).toContain("Only OPEN slots can be edited");
  });

  it("creates a slot and emits a CREATED event in the same transaction", async () => {
    const cookie = await cookieFor("user-fd-1", Role.FRONT_DESK, null);

    mockProviderFindUnique.mockResolvedValueOnce({
      id: PROVIDER_1_ID,
      displayName: "Dr. Ananya Rao",
      active: true,
    });
    mockAppointmentFindFirst.mockResolvedValueOnce(null);

    const txCreateAppt = vi.fn().mockResolvedValueOnce({
      id: SLOT_1_ID,
      providerId: PROVIDER_1_ID,
      status: AppointmentStatus.OPEN,
    });
    const txCreateEvent = vi.fn().mockResolvedValueOnce({ id: "evt-1" });

    mockTransaction.mockImplementationOnce(async (cb) =>
      cb({
        appointment: { create: txCreateAppt },
        appointmentEvent: { create: txCreateEvent },
      })
    );

    const res = await request(app)
      .post("/api/slots")
      .set("Cookie", cookie)
      .send({
        providerId: PROVIDER_1_ID,
        date: "2026-12-12",
        startTime: "10:00",
        durationMinutes: 30,
      });

    expect(res.status).toBe(201);
    expect(txCreateAppt).toHaveBeenCalledTimes(1);
    expect(txCreateEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          appointmentId: SLOT_1_ID,
          actorUserId: "user-fd-1",
          type: "CREATED",
          toStatus: AppointmentStatus.OPEN,
        }),
      })
    );
  });

  it("rejects with 403 when a provider attempts to reassign an appointment", async () => {
    const cookie = await cookieFor("user-prov-1", Role.PROVIDER, PROVIDER_1_ID);

    const res = await request(app)
      .post(`/api/appointments/${SLOT_1_ID}/reassign`)
      .set("Cookie", cookie)
      .send({ providerId: PROVIDER_2_ID });

    expect(res.status).toBe(403);
    expect(res.body.error).toBe("FORBIDDEN");
  });
});
