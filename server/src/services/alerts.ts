import {
  Role,
  type AlertCountResponse,
  type AlertItem,
  type AuthUser,
} from "@clinic/shared";
import { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { assertPolicy } from "../domain/policy";
import { formatClinicDate, formatClinicTime } from "../lib/clinicTime";
import { NotFoundError } from "../middleware/errors";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

interface AlertSqlRow {
  appointment_id: string;
  starts_at: Date;
  ends_at: Date;
  provider_id: string;
  provider_name: string;
  patient_id: string | null;
  patient_name: string | null;
  patient_phone: string | null;
  latest_dismissed_at: Date | null;
}

export async function listAlerts(
  actor: AuthUser,
  now: Date
): Promise<AlertItem[]> {
  assertPolicy(
    actor.role === Role.FRONT_DESK,
    "Only front-desk staff can view unconfirmed alerts"
  );

  const windowEnd = new Date(now.getTime() + DAY_MS);

  const rows = await prisma.$queryRaw<AlertSqlRow[]>(Prisma.sql`
    SELECT
      a.id AS appointment_id,
      a.starts_at,
      a.ends_at,
      a.provider_id,
      p.display_name AS provider_name,
      a.patient_id,
      pt.full_name AS patient_name,
      pt.phone AS patient_phone,
      MAX(d.dismissed_at) AS latest_dismissed_at
    FROM appointments a
    JOIN providers p ON p.id = a.provider_id
    LEFT JOIN patients pt ON pt.id = a.patient_id
    LEFT JOIN alert_dismissals d ON d.appointment_id = a.id
    WHERE a.status = 'REQUESTED'
      AND a.archived_at IS NULL
      AND a.starts_at > ${now}
      AND a.starts_at <= ${windowEnd}
    GROUP BY a.id, p.display_name, pt.full_name, pt.phone
    HAVING MAX(d.dismissed_at) IS NULL
        OR (${now} >= a.starts_at - INTERVAL '1 hour' AND MAX(d.dismissed_at) < a.starts_at - INTERVAL '1 hour')
    ORDER BY a.starts_at ASC
  `);

  return rows.map((row) => {
    const finalHourStartMs = row.starts_at.getTime() - HOUR_MS;
    const inFinalHour = now.getTime() >= finalHourStartMs;
    const dismissedBeforeFinalHour =
      row.latest_dismissed_at !== null &&
      row.latest_dismissed_at.getTime() < finalHourStartMs;

    return {
      appointmentId: row.appointment_id,
      startsAt: row.starts_at.toISOString(),
      endsAt: row.ends_at.toISOString(),
      dateLocal: formatClinicDate(row.starts_at),
      startTimeLocal: formatClinicTime(row.starts_at),
      endTimeLocal: formatClinicTime(row.ends_at),
      providerId: row.provider_id,
      providerName: row.provider_name,
      patientId: row.patient_id,
      patientName: row.patient_name,
      patientPhone: row.patient_phone,
      inFinalHour,
      dismissedBeforeFinalHour,
    };
  });
}

export async function getAlertCount(
  actor: AuthUser,
  now: Date
): Promise<AlertCountResponse> {
  assertPolicy(
    actor.role === Role.FRONT_DESK,
    "Only front-desk staff can view unconfirmed alerts"
  );

  const windowEnd = new Date(now.getTime() + DAY_MS);

  const rows = await prisma.$queryRaw<{ count: number }[]>(Prisma.sql`
    SELECT COUNT(*)::int AS count
    FROM (
      SELECT a.id
      FROM appointments a
      LEFT JOIN alert_dismissals d ON d.appointment_id = a.id
      WHERE a.status = 'REQUESTED'
        AND a.archived_at IS NULL
        AND a.starts_at > ${now}
        AND a.starts_at <= ${windowEnd}
      GROUP BY a.id
      HAVING MAX(d.dismissed_at) IS NULL
          OR (${now} >= a.starts_at - INTERVAL '1 hour' AND MAX(d.dismissed_at) < a.starts_at - INTERVAL '1 hour')
    ) AS visible_alerts
  `);

  return { count: rows[0]?.count ?? 0 };
}

export async function dismissAlert(
  actor: AuthUser,
  appointmentId: string,
  now: Date
): Promise<void> {
  assertPolicy(
    actor.role === Role.FRONT_DESK,
    "Only front-desk staff can dismiss alerts"
  );

  const appt = await prisma.appointment.findUnique({
    where: { id: appointmentId },
    select: { id: true },
  });

  if (!appt) {
    throw new NotFoundError("Appointment not found");
  }

  await prisma.alertDismissal.create({
    data: {
      appointmentId,
      dismissedBy: actor.id,
      dismissedAt: now,
    },
  });
}
