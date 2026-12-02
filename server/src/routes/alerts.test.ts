import { Role } from "@clinic/shared";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { SESSION_COOKIE_NAME, signSessionToken } from "../lib/session";

const {
  mockUserFindUnique,
  mockAppointmentFindUnique,
  mockAlertDismissalCreate,
  mockQueryRaw,
} = vi.hoisted(() => ({
  mockUserFindUnique: vi.fn(),
  mockAppointmentFindUnique: vi.fn(),
  mockAlertDismissalCreate: vi.fn(),
  mockQueryRaw: vi.fn(),
}));

vi.mock("../db", () => ({
  prisma: {
    user: { findUnique: mockUserFindUnique },
    appointment: { findUnique: mockAppointmentFindUnique },
    alertDismissal: { create: mockAlertDismissalCreate },
    $queryRaw: mockQueryRaw,
  },
}));

const APPT_ID = "44444444-4444-4444-8444-444444444444";
const PROV_1 = "11111111-1111-4111-8111-111111111111";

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

describe("Alerts routes", () => {
  const app = createApp();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects all alert routes for providers with 403", async () => {
    const c1 = await cookieFor("user-prov-1", Role.PROVIDER, PROV_1);
    const listRes = await request(app).get("/api/alerts").set("Cookie", c1);
    expect(listRes.status).toBe(403);

    const c2 = await cookieFor("user-prov-1", Role.PROVIDER, PROV_1);
    const countRes = await request(app)
      .get("/api/alerts/count")
      .set("Cookie", c2);
    expect(countRes.status).toBe(403);

    const c3 = await cookieFor("user-prov-1", Role.PROVIDER, PROV_1);
    const dismissRes = await request(app)
      .post(`/api/alerts/${APPT_ID}/dismiss`)
      .set("Cookie", c3);
    expect(dismissRes.status).toBe(403);
  });

  it("returns alerts, count, and dismisses for front desk", async () => {
    const c1 = await cookieFor("user-fd-1", Role.FRONT_DESK, null);
    const startsAt = new Date(Date.now() + 30 * 60 * 1000);
    const endsAt = new Date(startsAt.getTime() + 30 * 60 * 1000);

    mockQueryRaw.mockResolvedValueOnce([
      {
        appointment_id: APPT_ID,
        starts_at: startsAt,
        ends_at: endsAt,
        provider_id: PROV_1,
        provider_name: "Dr. Ananya Rao",
        patient_id: "pat-1",
        patient_name: "Rohan Verma",
        patient_phone: "9876543210",
        latest_dismissed_at: null,
      },
    ]);

    const listRes = await request(app).get("/api/alerts").set("Cookie", c1);
    expect(listRes.status).toBe(200);
    expect(listRes.body).toHaveLength(1);
    expect(listRes.body[0].inFinalHour).toBe(true);

    const c2 = await cookieFor("user-fd-1", Role.FRONT_DESK, null);
    mockQueryRaw.mockResolvedValueOnce([{ count: 1 }]);
    const countRes = await request(app)
      .get("/api/alerts/count")
      .set("Cookie", c2);
    expect(countRes.status).toBe(200);
    expect(countRes.body).toEqual({ count: 1 });

    const c3 = await cookieFor("user-fd-1", Role.FRONT_DESK, null);
    mockAppointmentFindUnique.mockResolvedValueOnce({ id: APPT_ID });
    mockAlertDismissalCreate.mockResolvedValueOnce({ id: "dis-1" });

    const dismissRes = await request(app)
      .post(`/api/alerts/${APPT_ID}/dismiss`)
      .set("Cookie", c3);
    expect(dismissRes.status).toBe(204);
  });
});
