import { AppointmentStatus, Role } from "@clinic/shared";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { SESSION_COOKIE_NAME, signSessionToken } from "../lib/session";

const {
  mockUserFindUnique,
  mockAppointmentFindUnique,
  mockVisitNoteFindMany,
  mockVisitNoteFindUnique,
  mockVisitNoteUpdate,
  mockEventFindMany,
  mockTransaction,
} = vi.hoisted(() => ({
  mockUserFindUnique: vi.fn(),
  mockAppointmentFindUnique: vi.fn(),
  mockVisitNoteFindMany: vi.fn(),
  mockVisitNoteFindUnique: vi.fn(),
  mockVisitNoteUpdate: vi.fn(),
  mockEventFindMany: vi.fn(),
  mockTransaction: vi.fn(),
}));

vi.mock("../db", () => ({
  prisma: {
    user: { findUnique: mockUserFindUnique },
    appointment: { findUnique: mockAppointmentFindUnique },
    visitNote: {
      findMany: mockVisitNoteFindMany,
      findUnique: mockVisitNoteFindUnique,
      update: mockVisitNoteUpdate,
    },
    appointmentEvent: {
      findMany: mockEventFindMany,
    },
    $transaction: mockTransaction,
  },
}));

const APPT_ID = "44444444-4444-4444-8444-444444444444";
const NOTE_ID = "66666666-6666-4666-8666-666666666666";
const PROV_1 = "11111111-1111-4111-8111-111111111111";
const PROV_2 = "22222222-2222-4222-8222-222222222222";
const PROV_3 = "33333333-3333-4333-8333-333333333333";

async function cookieFor(
  userId: string,
  name: string,
  role: Role,
  providerId: string | null
) {
  mockUserFindUnique.mockResolvedValueOnce({
    id: userId,
    name,
    role,
    provider: providerId ? { id: providerId } : null,
  });
  const token = await signSessionToken({ userId, role });
  return `${SESSION_COOKIE_NAME}=${token}`;
}

describe("Visit notes & timeline routes", () => {
  const app = createApp();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("allows scheduling provider to add a note and writes NOTE_ADDED snapshot", async () => {
    const cookie = await cookieFor(
      "user-prov-1",
      "Dr. Ananya Rao",
      Role.PROVIDER,
      PROV_1
    );

    mockAppointmentFindUnique.mockResolvedValueOnce({
      id: APPT_ID,
      providerId: PROV_1,
      supportingProviders: [{ providerId: PROV_2 }],
    });

    const createdAt = new Date("2026-12-12T05:00:00.000Z");
    const txCreateNote = vi.fn().mockResolvedValueOnce({
      id: NOTE_ID,
      appointmentId: APPT_ID,
      authorUserId: "user-prov-1",
      body: "Range of motion improved.",
      createdAt,
      updatedAt: createdAt,
      author: { name: "Dr. Ananya Rao" },
    });
    const txCreateEvent = vi.fn().mockResolvedValueOnce({ id: "evt-note-1" });

    mockTransaction.mockImplementationOnce(async (cb) =>
      cb({
        visitNote: { create: txCreateNote },
        appointmentEvent: { create: txCreateEvent },
      })
    );

    const res = await request(app)
      .post(`/api/appointments/${APPT_ID}/notes`)
      .set("Cookie", cookie)
      .send({ body: "Range of motion improved." });

    expect(res.status).toBe(201);
    expect(res.body.body).toBe("Range of motion improved.");
    expect(txCreateEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          appointmentId: APPT_ID,
          actorUserId: "user-prov-1",
          type: "NOTE_ADDED",
          payload: expect.objectContaining({
            noteId: NOTE_ID,
            authorName: "Dr. Ananya Rao",
            text: "Range of motion improved.",
          }),
        }),
      })
    );
  });

  it("allows supporting provider to add a note", async () => {
    const cookie = await cookieFor(
      "user-prov-2",
      "Dr. Vikram Mehta",
      Role.PROVIDER,
      PROV_2
    );

    mockAppointmentFindUnique.mockResolvedValueOnce({
      id: APPT_ID,
      providerId: PROV_1,
      supportingProviders: [{ providerId: PROV_2 }],
    });

    const now = new Date("2026-12-12T05:10:00.000Z");
    mockTransaction.mockImplementationOnce(async (cb) =>
      cb({
        visitNote: {
          create: vi.fn().mockResolvedValueOnce({
            id: NOTE_ID,
            appointmentId: APPT_ID,
            authorUserId: "user-prov-2",
            body: "Assisted with exercises.",
            createdAt: now,
            updatedAt: now,
            author: { name: "Dr. Vikram Mehta" },
          }),
        },
        appointmentEvent: { create: vi.fn().mockResolvedValueOnce({ id: "evt-2" }) },
      })
    );

    const res = await request(app)
      .post(`/api/appointments/${APPT_ID}/notes`)
      .set("Cookie", cookie)
      .send({ body: "Assisted with exercises." });

    expect(res.status).toBe(201);
  });

  it("rejects note creation with 403 for front desk and unrelated providers", async () => {
    const fdCookie = await cookieFor("user-fd-1", "Priya Sharma", Role.FRONT_DESK, null);
    mockAppointmentFindUnique.mockResolvedValueOnce({
      id: APPT_ID,
      providerId: PROV_1,
      supportingProviders: [{ providerId: PROV_2 }],
    });

    const fdRes = await request(app)
      .post(`/api/appointments/${APPT_ID}/notes`)
      .set("Cookie", fdCookie)
      .send({ body: "Front desk note" });
    expect(fdRes.status).toBe(403);

    const unrelatedCookie = await cookieFor(
      "user-prov-3",
      "Dr. Neha Kapoor",
      Role.PROVIDER,
      PROV_3
    );
    mockAppointmentFindUnique.mockResolvedValueOnce({
      id: APPT_ID,
      providerId: PROV_1,
      supportingProviders: [{ providerId: PROV_2 }],
    });

    const unrelatedRes = await request(app)
      .post(`/api/appointments/${APPT_ID}/notes`)
      .set("Cookie", unrelatedCookie)
      .send({ body: "Unrelated note" });
    expect(unrelatedRes.status).toBe(403);
  });

  it("allows only the author to edit a visit note", async () => {
    const otherCookie = await cookieFor(
      "user-prov-2",
      "Dr. Vikram Mehta",
      Role.PROVIDER,
      PROV_2
    );
    mockVisitNoteFindUnique.mockResolvedValueOnce({
      id: NOTE_ID,
      appointmentId: APPT_ID,
      authorUserId: "user-prov-1",
      body: "Original",
      createdAt: new Date(),
      updatedAt: new Date(),
      author: { name: "Dr. Ananya Rao" },
    });

    const forbiddenRes = await request(app)
      .patch(`/api/notes/${NOTE_ID}`)
      .set("Cookie", otherCookie)
      .send({ body: "Tampered" });
    expect(forbiddenRes.status).toBe(403);

    const authorCookie = await cookieFor(
      "user-prov-1",
      "Dr. Ananya Rao",
      Role.PROVIDER,
      PROV_1
    );
    const now = new Date();
    mockVisitNoteFindUnique.mockResolvedValueOnce({
      id: NOTE_ID,
      appointmentId: APPT_ID,
      authorUserId: "user-prov-1",
      body: "Original",
      createdAt: now,
      updatedAt: now,
      author: { name: "Dr. Ananya Rao" },
    });
    mockVisitNoteUpdate.mockResolvedValueOnce({
      id: NOTE_ID,
      appointmentId: APPT_ID,
      authorUserId: "user-prov-1",
      body: "Updated text",
      createdAt: now,
      updatedAt: now,
      author: { name: "Dr. Ananya Rao" },
    });

    const okRes = await request(app)
      .patch(`/api/notes/${NOTE_ID}`)
      .set("Cookie", authorCookie)
      .send({ body: "Updated text" });
    expect(okRes.status).toBe(200);
    expect(okRes.body.body).toBe("Updated text");
  });

  it("returns chronological timeline with actor name and role", async () => {
    const cookie = await cookieFor("user-fd-1", "Priya Sharma", Role.FRONT_DESK, null);

    mockAppointmentFindUnique.mockResolvedValueOnce({
      id: APPT_ID,
      providerId: PROV_1,
      supportingProviders: [],
    });
    mockEventFindMany.mockResolvedValueOnce([
      {
        id: "evt-1",
        appointmentId: APPT_ID,
        actorUserId: "user-fd-1",
        type: "STATUS_CHANGED",
        fromStatus: AppointmentStatus.REQUESTED,
        toStatus: AppointmentStatus.CONFIRMED,
        payload: null,
        createdAt: new Date("2026-12-12T04:00:00.000Z"),
        actor: { name: "Priya Sharma", role: Role.FRONT_DESK },
      },
    ]);

    const res = await request(app)
      .get(`/api/appointments/${APPT_ID}/timeline`)
      .set("Cookie", cookie);

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0]).toMatchObject({
      actorName: "Priya Sharma",
      actorRole: Role.FRONT_DESK,
      type: "STATUS_CHANGED",
      fromStatus: AppointmentStatus.REQUESTED,
      toStatus: AppointmentStatus.CONFIRMED,
    });
  });
});
