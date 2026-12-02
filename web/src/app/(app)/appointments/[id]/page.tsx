"use client";

import {
  AppointmentStatus,
  type AppointmentDetailResponse,
} from "@clinic/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { CareTeamPanel } from "@/components/CareTeamPanel";
import { NotesAndTimeline } from "@/components/NotesAndTimeline";
import { ApiError, apiFetch } from "@/lib/api";

const ACTION_LABEL: Record<AppointmentStatus, string> = {
  [AppointmentStatus.OPEN]: "Open",
  [AppointmentStatus.REQUESTED]: "Request",
  [AppointmentStatus.CONFIRMED]: "Confirm",
  [AppointmentStatus.CHECKED_IN]: "Check In",
  [AppointmentStatus.COMPLETED]: "Complete",
  [AppointmentStatus.NO_SHOW]: "Mark No Show",
  [AppointmentStatus.CANCELLED]: "Cancel Appointment",
};

export default function AppointmentDetailPage() {
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();

  const [toast, setToast] = useState<{
    type: "error" | "success";
    message: string;
  } | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");

  const { data: appt, isLoading, isError, error } = useQuery({
    queryKey: ["appointment", id],
    queryFn: () =>
      apiFetch<AppointmentDetailResponse>(`/api/appointments/${id}`),
  });

  const transitionMutation = useMutation({
    mutationFn: (payload: { to: AppointmentStatus; reason?: string }) =>
      apiFetch<AppointmentDetailResponse>(`/api/appointments/${id}/transition`, {
        method: "POST",
        body: JSON.stringify(payload),
      }),
      onSuccess: (updated) => {
      queryClient.setQueryData(["appointment", id], updated);
      queryClient.invalidateQueries({ queryKey: ["schedule"] });
      queryClient.invalidateQueries({ queryKey: ["appointment-timeline", id] });
      setCancelOpen(false);
      setCancelReason("");
      setToast({
        type: "success",
        message: `Status updated to ${updated.status}`,
      });
    },
    onError: (err) => {
      setToast({
        type: "error",
        message:
          err instanceof ApiError
            ? err.message
            : "Failed to update appointment status",
      });
    },
  });

  function handleAction(action: AppointmentStatus) {
    setToast(null);
    if (action === AppointmentStatus.CANCELLED) {
      setCancelOpen(true);
      return;
    }
    transitionMutation.mutate({ to: action });
  }

  function handleCancelSubmit(e: FormEvent) {
    e.preventDefault();
    setToast(null);
    transitionMutation.mutate({
      to: AppointmentStatus.CANCELLED,
      reason: cancelReason,
    });
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex items-center justify-between">
        <Link
          href="/schedule"
          className="text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          ← Back to Schedule
        </Link>
      </div>

      {toast && (
        <div
          role="alert"
          className={`fixed bottom-6 right-6 z-50 flex max-w-md items-start gap-3 rounded-lg border px-4 py-3 text-sm shadow-lg ${
            toast.type === "error"
              ? "border-red-200 bg-red-50 text-red-800"
              : "border-emerald-200 bg-emerald-50 text-emerald-800"
          }`}
        >
          <span className="flex-1">{toast.message}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="text-xs font-medium opacity-70 hover:opacity-100"
          >
            Dismiss
          </button>
        </div>
      )}

      {isLoading && (
        <p className="text-sm text-slate-600">Loading appointment...</p>
      )}

      {isError && (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          {error instanceof ApiError
            ? error.message
            : "Failed to load appointment"}
        </div>
      )}

      {appt && (
        <div className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <h1 className="text-xl font-semibold text-slate-900">
                {appt.patientName ?? "Open Slot"}
              </h1>
              <p className="mt-1 text-sm text-slate-600">
                {appt.dateLocal} • {appt.startTimeLocal}–{appt.endTimeLocal} (
                {appt.durationMinutes} min, {appt.clinicTz})
              </p>
            </div>

            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-800">
              {appt.status}
            </span>
          </div>

          <dl className="mt-4 grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="font-medium text-slate-500">Scheduling Provider</dt>
              <dd className="mt-1 text-slate-900">
                {appt.providerName} ({appt.providerSpecialty})
              </dd>
            </div>

            <div>
              <dt className="font-medium text-slate-500">Patient</dt>
              <dd className="mt-1 text-slate-900">
                {appt.patientName ? (
                  <>
                    <div>{appt.patientName}</div>
                    <div className="text-xs text-slate-600">
                      {appt.patientPhone}
                      {appt.patientEmail ? ` • ${appt.patientEmail}` : ""}
                    </div>
                  </>
                ) : (
                  "Unbooked"
                )}
              </dd>
            </div>

            {appt.cancelReason && (
              <div className="sm:col-span-2">
                <dt className="font-medium text-slate-500">
                  Cancellation Reason
                </dt>
                <dd className="mt-1 rounded-md bg-slate-50 p-2 text-slate-800">
                  {appt.cancelReason}
                </dd>
              </div>
            )}
          </dl>

          <div className="mt-6 border-t border-slate-100 pt-4">
            <h2 className="text-sm font-medium text-slate-700">Actions</h2>
            {appt.allowedActions.length === 0 ? (
              <p className="mt-2 text-sm text-slate-500">
                No status actions available for your role in this state.
              </p>
            ) : (
              <div className="mt-3 flex flex-wrap gap-2">
                {appt.allowedActions.map((action) => {
                  const isCancel = action === AppointmentStatus.CANCELLED;
                  return (
                    <button
                      key={action}
                      type="button"
                      onClick={() => handleAction(action)}
                      disabled={transitionMutation.isPending}
                      className={
                        isCancel
                          ? "rounded-md border border-red-300 bg-white px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-60"
                          : "rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
                      }
                    >
                      {ACTION_LABEL[action]}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {appt && <CareTeamPanel appt={appt} onNotify={setToast} />}

      {appt && <NotesAndTimeline appointmentId={appt.id} onNotify={setToast} />}

      {cancelOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-6 shadow-lg">
            <h2 className="text-lg font-semibold text-slate-900">
              Cancel Appointment
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              A cancellation reason is required and will be recorded in the
              immutable timeline.
            </p>
            <form onSubmit={handleCancelSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700">
                  Reason
                </label>
                <textarea
                  rows={3}
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="e.g. Patient travelling"
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                  required
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCancelOpen(false)}
                  className="rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
                >
                  Keep Appointment
                </button>
                <button
                  type="submit"
                  disabled={transitionMutation.isPending}
                  className="rounded-md bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-60"
                >
                  {transitionMutation.isPending
                    ? "Cancelling..."
                    : "Confirm Cancellation"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
