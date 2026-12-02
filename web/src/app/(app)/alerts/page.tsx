"use client";

import type { AlertItem } from "@clinic/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { ApiError, apiFetch } from "@/lib/api";

export default function AlertsPage() {
  const queryClient = useQueryClient();
  const [actionError, setActionError] = useState<string | null>(null);

  const { data: alerts = [], isLoading, isError, error } = useQuery({
    queryKey: ["alerts", "list"],
    queryFn: () => apiFetch<AlertItem[]>("/api/alerts"),
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });

  const dismissMutation = useMutation({
    mutationFn: (appointmentId: string) =>
      apiFetch(`/api/alerts/${appointmentId}/dismiss`, {
        method: "POST",
      }),
    onSuccess: () => {
      setActionError(null);
      queryClient.invalidateQueries({ queryKey: ["alerts"] });
    },
    onError: (err) => {
      setActionError(
        err instanceof ApiError ? err.message : "Failed to dismiss alert"
      );
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Unconfirmed Appointment Alerts
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Appointments still in Requested status within 24 hours of start time.
          Dismissed alerts reappear inside the final hour.
        </p>
      </div>

      {actionError && (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          {actionError}
        </div>
      )}

      {isLoading && <p className="text-sm text-slate-600">Loading alerts...</p>}

      {isError && (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          {error instanceof ApiError ? error.message : "Failed to load alerts"}
        </div>
      )}

      {!isLoading && !isError && alerts.length === 0 && (
        <div className="rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-600">
          No unconfirmed alerts right now.
        </div>
      )}

      {alerts.length > 0 && (
        <div className="space-y-3">
          {alerts.map((alert) => (
            <div
              key={alert.appointmentId}
              className={`flex flex-wrap items-center justify-between gap-4 rounded-lg border bg-white p-4 shadow-sm ${
                alert.inFinalHour
                  ? "border-red-300 bg-red-50/40"
                  : "border-slate-200"
              }`}
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-slate-900">
                    {alert.patientName ?? "Unknown Patient"}
                  </span>
                  {alert.patientPhone && (
                    <span className="text-xs text-slate-500">
                      {alert.patientPhone}
                    </span>
                  )}
                  {alert.inFinalHour && (
                    <span className="rounded-full bg-red-600 px-2 py-0.5 text-[11px] font-medium text-white">
                      Final hour
                    </span>
                  )}
                  {alert.dismissedBeforeFinalHour && (
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                      Reappeared
                    </span>
                  )}
                </div>

                <div className="text-sm text-slate-600">
                  {alert.dateLocal} {alert.startTimeLocal}–{alert.endTimeLocal} •{" "}
                  {alert.providerName}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Link
                  href={`/appointments/${alert.appointmentId}`}
                  className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
                >
                  Review &amp; Confirm
                </Link>
                <button
                  type="button"
                  onClick={() => dismissMutation.mutate(alert.appointmentId)}
                  disabled={dismissMutation.isPending}
                  className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                >
                  Dismiss
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
