import "dotenv/config";
import { AppointmentStatus, Role, type AuthUser } from "@clinic/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "../db";
import { isAlertVisible } from "../domain/alerts";
import { getAlertCount, listAlerts } from "./alerts";

const hasDatabase = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDatabase)("Alerts SQL vs pure function agreement", () => {
  let userId: string;
  let providerId: string;
  let patientId: string;
  const createdAppointmentIds: string[] = [];

  const baseNow = new Date("2031-05-10T08:00:00.000Z");
  const hoursFromNow = (h: number) =>
    new Date(baseNow.getTime() + h * 60 * 60 * 1000);

  let idTooFar: string;
  let idVisible: string;
  let idDismissedEarly: string;
  let idDismissedFinalHour: string;
  let idConfirmed: string;

  const frontDeskActor: AuthUser = {
    id: "fd-test",
    name: "Test Front Desk",
    role: Role.FRONT_DESK,
    providerId: null,
  };

  beforeAll(async () => {
    const suffix = Date.now();
    const user = await prisma.user.create({
      data: {
        email: `alerts-test-${suffix}@example.com`,
        passwordHash: "not-used",
        name: "Alerts Test User",
        role: "FRONT_DESK",
      },
    });
    userId = user.id;

    const provider = await prisma.provider.create({
      data: {
        displayName: `Dr. Alerts ${suffix}`,
        specialty: "Physiotherapy",
      },
    });
    providerId = provider.id;

    const patient = await prisma.patient.create({
      data: {
        fullName: "Alerts Test Patient",
        phone: "9999999999",
      },
    });
    patientId = patient.id;

    const makeAppt = async (
      offsetHours: number,
      status: AppointmentStatus
    ) => {
      const startsAt = hoursFromNow(offsetHours);
      const endsAt = new Date(startsAt.getTime() + 30 * 60 * 1000);
      const appt = await prisma.appointment.create({
        data: {
          providerId,
          patientId,
          startsAt,
          endsAt,
          durationMinutes: 30,
          status,
          createdBy: userId,
        },
      });
      createdAppointmentIds.push(appt.id);
      return appt.id;
    };

    idTooFar = await makeAppt(29, AppointmentStatus.REQUESTED);
    idVisible = await makeAppt(10, AppointmentStatus.REQUESTED);
    idDismissedEarly = await makeAppt(5, AppointmentStatus.REQUESTED);
    idDismissedFinalHour = await makeAppt(0.75, AppointmentStatus.REQUESTED);
    idConfirmed = await makeAppt(4, AppointmentStatus.CONFIRMED);

    // Dismiss idDismissedEarly at baseNow (5h before start)
    await prisma.alertDismissal.create({
      data: {
        appointmentId: idDismissedEarly,
        dismissedBy: userId,
        dismissedAt: baseNow,
      },
    });

    // Dismiss idDismissedFinalHour at baseNow (45m before start, inside final hour)
    await prisma.alertDismissal.create({
      data: {
        appointmentId: idDismissedFinalHour,
        dismissedBy: userId,
        dismissedAt: baseNow,
      },
    });
  }, 30_000);

  afterAll(async () => {
    if (createdAppointmentIds.length === 0) return;
    await prisma.alertDismissal.deleteMany({
      where: { appointmentId: { in: createdAppointmentIds } },
    });
    await prisma.appointment.deleteMany({
      where: { id: { in: createdAppointmentIds } },
    });
    await prisma.patient.deleteMany({ where: { id: patientId } });
    await prisma.provider.deleteMany({ where: { id: providerId } });
    await prisma.user.deleteMany({ where: { id: userId } });
    await prisma.$disconnect();
  }, 30_000);

  it("matches isAlertVisible at 3h before and 59m before idDismissedEarly start", async () => {
    const checkPoints = [
      hoursFromNow(2), // 3h before idDismissedEarly (hidden)
      hoursFromNow(4.02), // 59m before idDismissedEarly (reappears)
    ];

    const dbAppts = await prisma.appointment.findMany({
      where: { id: { in: createdAppointmentIds } },
      include: { alertDismissals: true },
    });

    for (const checkNow of checkPoints) {
      const sqlAlerts = await listAlerts(frontDeskActor, checkNow);
      const sqlCount = await getAlertCount(frontDeskActor, checkNow);
      const sqlIds = new Set(
        sqlAlerts
          .map((a) => a.appointmentId)
          .filter((id) => createdAppointmentIds.includes(id))
      );

      expect(sqlCount.count).toBe(sqlAlerts.length);

      for (const appt of dbAppts) {
        const expected = isAlertVisible(
          {
            status: appt.status as AppointmentStatus,
            archivedAt: appt.archivedAt,
            startsAt: appt.startsAt,
          },
          appt.alertDismissals,
          checkNow
        );
        expect(sqlIds.has(appt.id)).toBe(expected);
      }

      // Sanity check specific fixtures
      expect(sqlIds.has(idTooFar)).toBe(false);
      expect(sqlIds.has(idConfirmed)).toBe(false);
      expect(sqlIds.has(idVisible)).toBe(true);
      expect(sqlIds.has(idDismissedFinalHour)).toBe(false);
    }
  }, 30_000);
});
