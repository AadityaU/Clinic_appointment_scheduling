"use client";

import type { DashboardResponse, WeeklyNoShowPoint } from "@clinic/shared";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ApiError, apiFetch } from "@/lib/api";

interface ChartDatum extends WeeklyNoShowPoint {
  ratePct: number | null;
}

function NoShowTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload: ChartDatum }>;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0].payload;
  const formattedRate =
    item.rate === null ? "–" : `${(item.rate * 100).toFixed(1)}%`;

  return (
    <div className="rounded-md border border-slate-200 bg-white p-3 text-xs shadow-md">
      <div className="font-semibold text-slate-900">
        Week of {item.weekStart}
      </div>
      <div className="mt-1 text-slate-700">
        No-show rate: <strong>{formattedRate}</strong> ({item.noShowCount} /{" "}
        {item.totalRelevant})
      </div>
      <div className="mt-1 text-[11px] text-slate-500">
        Rate = NO_SHOW / (COMPLETED + NO_SHOW + CHECKED_IN)
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["dashboard"],
    queryFn: () => apiFetch<DashboardResponse>("/api/dashboard"),
  });

  const chartData: ChartDatum[] =
    data?.weeklyNoShowRate.map((w) => ({
      ...w,
      ratePct: w.rate !== null ? Math.round(w.rate * 1000) / 10 : null,
    })) ?? [];

  const maxProviderCount = Math.max(
    1,
    ...(data?.byProvider.map((p) => p.count) ?? [1])
  );
  const maxStatusCount = Math.max(
    1,
    ...(data?.byStatus.map((s) => s.count) ?? [1])
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Clinic Dashboard
          </h1>
          {data && (
            <p className="text-xs text-slate-500">
              Timezone: {data.clinicTz} • Weeks start Monday
            </p>
          )}
        </div>

        <div className="flex gap-2">
          <Link
            href="/schedule"
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Open Schedule
          </Link>
          <Link
            href="/appointments"
            className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800"
          >
            Find Appointments
          </Link>
        </div>
      </div>

      {isLoading && (
        <p className="text-sm text-slate-600">Loading dashboard metrics...</p>
      )}

      {isError && (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          {error instanceof ApiError
            ? error.message
            : "Failed to load dashboard"}
        </div>
      )}

      {data && (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
              <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
                Appointments Today
              </p>
              <p className="mt-2 text-3xl font-semibold text-slate-900">
                {data.tiles.appointmentsToday}
              </p>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
              <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
                Checked In Now
              </p>
              <p className="mt-2 text-3xl font-semibold text-slate-900">
                {data.tiles.checkedInNow}
              </p>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
              <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
                No-Shows This Week
              </p>
              <p className="mt-2 text-3xl font-semibold text-slate-900">
                {data.tiles.noShowsThisWeek}
              </p>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
              <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
                Confirmed Upcoming
              </p>
              <p className="mt-2 text-3xl font-semibold text-slate-900">
                {data.tiles.confirmedUpcoming}
              </p>
            </div>
          </div>

          <section className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-lg font-semibold text-slate-900">
                8-Week No-Show Rate
              </h2>
              <span className="text-xs text-slate-500">
                NO_SHOW / (COMPLETED + NO_SHOW + CHECKED_IN) — “–” when 0
              </span>
            </div>

            <div className="mt-4 h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                  <YAxis
                    domain={[0, 100]}
                    tickFormatter={(v) => `${v}%`}
                    tick={{ fontSize: 12 }}
                  />
                  <Tooltip content={<NoShowTooltip />} />
                  <Bar dataKey="ratePct" fill="#0f172a" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="mt-4 grid grid-cols-4 gap-2 border-t border-slate-100 pt-3 text-center text-xs sm:grid-cols-8">
              {chartData.map((w) => (
                <div key={w.weekStart} className="rounded bg-slate-50 p-1.5">
                  <div className="text-slate-500">{w.label}</div>
                  <div className="mt-0.5 font-mono font-medium text-slate-900">
                    {w.ratePct === null ? "–" : `${w.ratePct}%`}
                  </div>
                </div>
              ))}
            </div>
          </section>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="text-lg font-semibold text-slate-900">
                Booked Appointments by Provider
              </h2>
              <div className="mt-4 space-y-3">
                {data.byProvider.length === 0 ? (
                  <p className="text-sm text-slate-500">No providers found.</p>
                ) : (
                  data.byProvider.map((p) => (
                    <div key={p.providerId} className="space-y-1 text-sm">
                      <div className="flex justify-between">
                        <span className="font-medium text-slate-800">
                          {p.providerName}
                        </span>
                        <span className="font-mono text-slate-600">
                          {p.count}
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-slate-900"
                          style={{
                            width: `${Math.round((p.count / maxProviderCount) * 100)}%`,
                          }}
                        />
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>

            <section className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="text-lg font-semibold text-slate-900">
                All Slots &amp; Appointments by Status
              </h2>
              <div className="mt-4 space-y-3">
                {data.byStatus.map((s) => (
                  <div key={s.status} className="space-y-1 text-sm">
                    <div className="flex justify-between">
                      <span className="font-medium text-slate-800">
                        {s.status}
                      </span>
                      <span className="font-mono text-slate-600">{s.count}</span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-slate-700"
                        style={{
                          width: `${Math.round((s.count / maxStatusCount) * 100)}%`,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
