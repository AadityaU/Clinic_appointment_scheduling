import { Role } from "@clinic/shared";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { SESSION_COOKIE_NAME, signSessionToken } from "../lib/session";

const {
  mockUserFindUnique,
  mockAppointmentFindUnique,
  mockVisitNoteFindUnique,
} = vi.hoisted(() => ({
  mockUserFindUnique: vi.fn(),
  mockAppointmentFindUnique: vi.fn(),
  mockVisitNoteFindUnique: vi.fn(),
}));

vi.mock("../db", () => ({
  prisma: {
    user: { findUnique: mockUserFindUnique },
    appointment: { findUnique: mockAppointmentFindUnique },
    visitNote: { findUnique: mockVisitNoteFindUnique },
  },
}));

const PROV_1 = "11111111-1111-4111-8111-111111111111";
const PROV_2 = "22222222-2222-4222-8222-222222222222";
const APPT_ID = "44444444-4444-4444-8444-444444444444";
const NOTE_ID = "66666666-6666-4666-8666-666666666666";

async function providerCookie() {
  mockUserFindUnique.mockResolvedValueOnce({
    id: "user-prov-1",
    name: "Dr. Ananya Rao",
    role: Role.PROVIDER,
    provider: { id: PROV_1 },
  });
  const token = await signSessionToken({
    userId: "user-prov-1",
    role: Role.PROVIDER,
  });
  return `${SESSION_COOKIE_NAME}=${token}`;
}

describe("provider cannot…", () => {
  const app = createApp();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("create a slot for another provider (403)", async () => {
    const cookie = await providerCookie();
    const res = await request(app)
      .post("/api/slots")
      .set("Cookie", cookie)
      .send({
        providerId: PROV_2,
        date: "2026-12-12",
        startTime: "10:00",
        durationMinutes: 30,
      });

    expect(res.status).toBe(403);
    expect(res.body.error).toBe("FORBIDDEN");
    expect(typeof res.body.message).toBe("string");
  });

  it("reassign an appointment (403)", async () => {
    const cookie = await providerCookie();
    const res = await request(app)
      .post(`/api/appointments/${APPT_ID}/reassign`)
      .set("Cookie", cookie)
      .send({ providerId: PROV_2 });

    expect(res.status).toBe(403);
    expect(res.body.error).toBe("FORBIDDEN");
    expect(typeof res.body.message).toBe("string");
  });

  it("view another provider's appointment (403)", async () => {
    const cookie = await providerCookie();
    mockAppointmentFindUnique.mockResolvedValueOnce({
      id: APPT_ID,
      providerId: PROV_2,
      supportingProviders: [],
    });

    const res = await request(app)
      .get(`/api/appointments/${APPT_ID}`)
      .set("Cookie", cookie);

    expect(res.status).toBe(403);
    expect(res.body.error).toBe("FORBIDDEN");
    expect(typeof res.body.message).toBe("string");
  });

  it("dismiss an alert (403)", async () => {
    const cookie = await providerCookie();
    const res = await request(app)
      .post(`/api/alerts/${APPT_ID}/dismiss`)
      .set("Cookie", cookie);

    expect(res.status).toBe(403);
    expect(res.body.error).toBe("FORBIDDEN");
    expect(typeof res.body.message).toBe("string");
  });

  it("export another provider's CSV (403)", async () => {
    const cookie = await providerCookie();
    const res = await request(app)
      .get(`/api/schedule/export?date=2026-12-12&providerId=${PROV_2}`)
      .set("Cookie", cookie);

    expect(res.status).toBe(403);
    expect(res.body.error).toBe("FORBIDDEN");
    expect(typeof res.body.message).toBe("string");
  });

  it("edit someone else's note (403)", async () => {
    const cookie = await providerCookie();
    mockVisitNoteFindUnique.mockResolvedValueOnce({
      id: NOTE_ID,
      appointmentId: APPT_ID,
      authorUserId: "user-prov-2",
      body: "Original note",
      createdAt: new Date(),
      updatedAt: new Date(),
      author: { name: "Dr. Vikram Mehta" },
    });

    const res = await request(app)
      .patch(`/api/notes/${NOTE_ID}`)
      .set("Cookie", cookie)
      .send({ body: "Edited by someone else" });

    expect(res.status).toBe(403);
    expect(res.body.error).toBe("FORBIDDEN");
    expect(typeof res.body.message).toBe("string");
  });
});
