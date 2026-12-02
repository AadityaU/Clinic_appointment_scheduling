import {
  AppointmentStatus,
  Role,
  type AuthUser,
  type DashboardResponse,
} from "@clinic/shared";
import { Prisma } from "@prisma/client";
import { prisma } from "../db";
import {
  clinicDayRangeUtc,
  formatClinicDate,
  getClinicTz,
  getClinicWeekBounds,
  getLastNWeekBuckets,
} from "../lib/clinicTime";

interface WeeklyRawRow {
  week_start: string;
  no_show_count: number;
  total_relevant: number;
}

export async function getDashboard(
  actor: AuthUser,
  now: Date
): Promise<DashboardResponse> {
  const tz = getClinicTz();
  const { buckets, rangeStart, rangeEnd } = getLastNWeekBuckets(now, 8, tz);

  if (actor.role === Role.PROVIDER && !actor.providerId) {
    return {
      clinicTz: tz,
      tiles: {
        appointmentsToday: 0,
        checkedInNow: 0,
        noShowsThisWeek: 0,
        confirmedUpcoming: 0,
      },
      byProvider: [],
      byStatus: [],
      weeklyNoShowRate: buckets.map((b) => ({
        weekStart: b.weekStart,
        label: b.label,
        noShowCount: 0,
        totalRelevant: 0,
        rate: null,
      })),
    };
  }

  const providerScope: Prisma.AppointmentWhereInput =
    actor.role === Role.PROVIDER && actor.providerId
      ? { providerId: actor.providerId }
      : {};

  const todayStr = formatClinicDate(now);
  const { dayStart, dayEnd } = clinicDayRangeUtc(todayStr);
  const { weekStart, weekEnd } = getClinicWeekBounds(now, tz);

  const providerSqlFilter =
    actor.role === Role.PROVIDER && actor.providerId
      ? Prisma.sql`AND provider_id = ${actor.providerId}::uuid`
      : Prisma.empty;

  const [
    appointmentsToday,
    checkedInNow,
    noShowsThisWeek,
    confirmedUpcoming,
    statusGroups,
    providerGroups,
    providers,
    weeklyRows,
  ] = await Promise.all([
    prisma.appointment.count({
      where: {
        ...providerScope,
        archivedAt: null,
        status: {
          notIn: [AppointmentStatus.OPEN, AppointmentStatus.CANCELLED],
        },
        startsAt: { gte: dayStart, lt: dayEnd },
      },
    }),
    prisma.appointment.count({
      where: {
        ...providerScope,
        archivedAt: null,
        status: AppointmentStatus.CHECKED_IN,
      },
    }),
    prisma.appointment.count({
      where: {
        ...providerScope,
        archivedAt: null,
        status: AppointmentStatus.NO_SHOW,
        startsAt: { gte: weekStart, lt: weekEnd },
      },
    }),
    prisma.appointment.count({
      where: {
        ...providerScope,
        archivedAt: null,
        status: AppointmentStatus.CONFIRMED,
        startsAt: { gt: now },
      },
    }),
    prisma.appointment.groupBy({
      by: ["status"],
      where: { ...providerScope, archivedAt: null },
      _count: { _all: true },
    }),
    prisma.appointment.groupBy({
      by: ["providerId"],
      where: {
        ...providerScope,
        archivedAt: null,
        status: { not: AppointmentStatus.OPEN },
      },
      _count: { _all: true },
    }),
    prisma.provider.findMany({
      where: {
        active: true,
        ...(actor.role === Role.PROVIDER && actor.providerId
          ? { id: actor.providerId }
          : {}),
      },
      orderBy: { displayName: "asc" },
      select: { id: true, displayName: true },
    }),
    prisma.$queryRaw<WeeklyRawRow[]>(Prisma.sql`
      SELECT
        to_char(date_trunc('week', starts_at AT TIME ZONE ${tz}), 'YYYY-MM-DD') AS week_start,
        COUNT(*) FILTER (WHERE status = 'NO_SHOW')::int AS no_show_count,
        COUNT(*) FILTER (WHERE status IN ('COMPLETED', 'NO_SHOW', 'CHECKED_IN'))::int AS total_relevant
      FROM appointments
      WHERE archived_at IS NULL
        AND starts_at >= ${rangeStart}
        AND starts_at < ${rangeEnd}
        ${providerSqlFilter}
      GROUP BY 1
      ORDER BY 1 ASC
    `),
  ]);

  const providerCountMap = new Map(
    providerGroups.map((g) => [g.providerId, g._count._all])
  );
  const byProvider = providers.map((p) => ({
    providerId: p.id,
    providerName: p.displayName,
    count: providerCountMap.get(p.id) ?? 0,
  }));

  const statusCountMap = new Map(
    statusGroups.map((g) => [g.status as AppointmentStatus, g._count._all])
  );
  const byStatus = Object.values(AppointmentStatus).map((status) => ({
    status,
    count: statusCountMap.get(status) ?? 0,
  }));

  const weeklyMap = new Map(weeklyRows.map((r) => [r.week_start, r]));
  const weeklyNoShowRate = buckets.map((b) => {
    const row = weeklyMap.get(b.weekStart);
    const noShowCount = row?.no_show_count ?? 0;
    const totalRelevant = row?.total_relevant ?? 0;
    return {
      weekStart: b.weekStart,
      label: b.label,
      noShowCount,
      totalRelevant,
      rate: totalRelevant > 0 ? noShowCount / totalRelevant : null,
    };
  });

  return {
    clinicTz: tz,
    tiles: {
      appointmentsToday,
      checkedInNow,
      noShowsThisWeek,
      confirmedUpcoming,
    },
    byProvider,
    byStatus,
    weeklyNoShowRate,
  };
}
