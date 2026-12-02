"use client";

import {
  AppointmentStatus,
  Role,
  type AuthUser,
  type ProviderOption,
  type ScheduleResponse,
  type ScheduleSlot,
} from "@clinic/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import {
  ReassignDialog,
  RequestSlotDialog,
  SlotFormDialog,
} from "@/components/SlotDialogs";
import { ApiError, apiFetch } from "@/lib/api";

function todayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export default function SchedulePage() {
  const queryClient = useQueryClient();
  const [date, setDate] = useState(todayDateString);
  const [includeArchived, setIncludeArchived] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [editingSlot, setEditingSlot] = useState<ScheduleSlot | null>(null);
  const [requestingSlot, setRequestingSlot] = useState<ScheduleSlot | null>(null);
  const [reassigningSlot, setReassigningSlot] = useState<ScheduleSlot | null>(null);

  const { data: me } = useQuery({
    queryKey: ["me"],
    queryFn: () => apiFetch<AuthUser>("/api/auth/me"),
  });

  const { data: providers = [] } = useQuery({
    queryKey: ["providers"],
    queryFn: () => apiFetch<ProviderOption[]>("/api/providers"),
  });

  const { data: schedule, isLoading, isError, error } = useQuery({
    queryKey: ["schedule", date, includeArchived],
    queryFn: () =>
      apiFetch<ScheduleResponse>(
        `/api/schedule?date=${date}&includeArchived=${includeArchived}`
      ),
  });

  const invalidateSchedule = () => {
    setActionError(null);
    queryClient.invalidateQueries({ queryKey: ["schedule"] });
  };

  const archiveMutation = useMutation({
    mutationFn: (slotId: string) =>
      apiFetch(`/api/slots/${slotId}/archive`, { method: "POST" }),
    onSuccess: invalidateSchedule,
    onError: (err) => {
      setActionError(
        err instanceof ApiError ? err.message : "Failed to archive slot"
      );
    },
  });

  const restoreMutation = useMutation({
    mutationFn: (slotId: string) =>
      apiFetch(`/api/slots/${slotId}/restore`, { method: "POST" }),
    onSuccess: invalidateSchedule,
    onError: (err) => {
      setActionError(
        err instanceof ApiError ? err.message : "Failed to restore slot"
      );
    },
  });

  const isFrontDesk = me?.role === Role.FRONT_DESK;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Daily Schedule
          </h1>
          {schedule && (
            <p className="text-xs text-slate-500">
              Timezone: {schedule.clinicTz}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm"
          />

          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={includeArchived}
              onChange={(e) => setIncludeArchived(e.target.checked)}
              className="rounded border-slate-300"
            />
            Show archived
          </label>

          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            disabled={providers.length === 0}
            className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
          >
            New Slot
          </button>

          {isFrontDesk && (
            <Link
              href="/schedule/bulk"
              className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Bulk Generate
            </Link>
          )}

          <a
            href={`/api/schedule/export?date=${date}`}
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Export CSV
          </a>
        </div>
      </div>

      {actionError && (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {actionError}
        </div>
      )}

      {isLoading && (
        <p className="text-sm text-slate-600">Loading schedule...</p>
      )}

      {isError && (
        <p className="text-sm text-red-600">
          Failed to load schedule: {error.message}
        </p>
      )}

      {schedule && schedule.providers.length === 0 && (
        <div className="rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-600">
          No providers available for your account.
        </div>
      )}

      {schedule && schedule.providers.length > 0 && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {schedule.providers.map((group) => (
            <section
              key={group.provider.id}
              className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm"
            >
              <div className="border-b border-slate-100 pb-3">
                <h2 className="font-semibold text-slate-900">
                  {group.provider.displayName}
                </h2>
                <p className="text-xs text-slate-500">
                  {group.provider.specialty}
                </p>
              </div>

              <div className="mt-3 space-y-3">
                {group.slots.length === 0 ? (
                  <p className="text-sm text-slate-500">No slots for this day.</p>
                ) : (
                  group.slots.map((slot) => {
                    const isArchived = slot.archivedAt !== null;
                    const isOpen = slot.status === AppointmentStatus.OPEN;
                    const canReassignSlot =
                      isFrontDesk &&
                      !isArchived &&
                      (slot.status === AppointmentStatus.OPEN ||
                        slot.status === AppointmentStatus.REQUESTED ||
                        slot.status === AppointmentStatus.CONFIRMED);

                    return (
                      <div
                        key={slot.id}
                        className={`rounded-md border p-3 text-sm ${
                          isArchived
                            ? "border-dashed border-slate-300 bg-slate-50 opacity-75"
                            : "border-slate-200 bg-white"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-medium text-slate-900">
                            {slot.startTimeLocal}–{slot.endTimeLocal}
                          </span>
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                            {slot.status}
                          </span>
                        </div>

                        <div className="mt-1 text-xs text-slate-600">
                          {slot.durationMinutes} min
                          {slot.patientName ? ` • ${slot.patientName}` : " • Unbooked"}
                          {isArchived ? " • Archived" : ""}
                        </div>

                        <div className="mt-3 flex flex-wrap gap-2">
                          <Link
                            href={`/appointments/${slot.id}`}
                            className="rounded border border-slate-300 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            Details
                          </Link>
                          {!isArchived && isOpen && (
                            <>
                              <button
                                type="button"
                                onClick={() => setRequestingSlot(slot)}
                                className="rounded border border-slate-300 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                              >
                                Request
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingSlot(slot)}
                                className="rounded border border-slate-300 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                              >
                                Edit
                              </button>
                            </>
                          )}

                          {canReassignSlot && (
                            <button
                              type="button"
                              onClick={() => setReassigningSlot(slot)}
                              className="rounded border border-slate-300 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              Reassign
                            </button>
                          )}

                          {!isArchived ? (
                            <button
                              type="button"
                              onClick={() => archiveMutation.mutate(slot.id)}
                              disabled={archiveMutation.isPending}
                              className="rounded border border-slate-300 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              Archive
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => restoreMutation.mutate(slot.id)}
                              disabled={restoreMutation.isPending}
                              className="rounded border border-slate-300 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              Restore
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </section>
          ))}
        </div>
      )}

      {(createOpen || editingSlot) && providers.length > 0 && (
        <SlotFormDialog
          providers={providers}
          defaultDate={date}
          editingSlot={editingSlot}
          onClose={() => {
            setCreateOpen(false);
            setEditingSlot(null);
          }}
          onSaved={invalidateSchedule}
        />
      )}

      {requestingSlot && (
        <RequestSlotDialog
          slot={requestingSlot}
          onClose={() => setRequestingSlot(null)}
          onSaved={invalidateSchedule}
        />
      )}

      {reassigningSlot && (
        <ReassignDialog
          slot={reassigningSlot}
          providers={providers}
          onClose={() => setReassigningSlot(null)}
          onSaved={invalidateSchedule}
        />
      )}
    </div>
  );
}
