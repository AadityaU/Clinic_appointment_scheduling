import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "./db";

const hasDatabase = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDatabase)("Database constraints and triggers", () => {
  let userId: string;
  let providerId: string;
  let appointmentId: string;
  let eventId: string;

  beforeAll(async () => {
    const suffix = Date.now();
    const user = await prisma.user.create({
      data: {
        email: `db-test-${suffix}@example.com`,
        passwordHash: "not-used",
        name: "DB Test Front Desk",
        role: "FRONT_DESK",
      },
    });
    userId = user.id;

    const provider = await prisma.provider.create({
      data: {
        displayName: `Dr. Test ${suffix}`,
        specialty: "Physiotherapy",
      },
    });
    providerId = provider.id;

    const startsAt = new Date("2030-01-15T10:00:00.000Z");
    const endsAt = new Date("2030-01-15T10:30:00.000Z");

    const appt = await prisma.appointment.create({
      data: {
        providerId,
        startsAt,
        endsAt,
        durationMinutes: 30,
        status: "OPEN",
        createdBy: userId,
      },
    });
    appointmentId = appt.id;

    const event = await prisma.appointmentEvent.create({
      data: {
        appointmentId,
        actorUserId: userId,
        type: "CREATED",
        toStatus: "OPEN",
      },
    });
    eventId = event.id;
  });

  afterAll(async () => {
    if (!appointmentId) return;
    await prisma.$executeRawUnsafe(
      'ALTER TABLE "appointment_events" DISABLE TRIGGER appointment_events_immutable;'
    );
    try {
      await prisma.appointmentEvent.deleteMany({ where: { appointmentId } });
      await prisma.appointment.deleteMany({ where: { id: appointmentId } });
      await prisma.provider.deleteMany({ where: { id: providerId } });
      await prisma.user.deleteMany({ where: { id: userId } });
    } finally {
      await prisma.$executeRawUnsafe(
        'ALTER TABLE "appointment_events" ENABLE TRIGGER appointment_events_immutable;'
      );
      await prisma.$disconnect();
    }
  });

  it("rejects an overlapping active slot for the same provider", async () => {
    await expect(
      prisma.appointment.create({
        data: {
          providerId,
          startsAt: new Date("2030-01-15T10:15:00.000Z"),
          endsAt: new Date("2030-01-15T10:45:00.000Z"),
          durationMinutes: 30,
          status: "OPEN",
          createdBy: userId,
        },
      })
    ).rejects.toThrow(/appointments_no_overlap_excl|conflicting key value|23P01/i);
  });

  it("rejects updating an appointment_events row", async () => {
    await expect(
      prisma.appointmentEvent.update({
        where: { id: eventId },
        data: { payload: { tampered: true } },
      })
    ).rejects.toThrow(/append-only/i);
  });
});
