"use client";

import {
  Role,
  type AppointmentDetailResponse,
  type AuthUser,
  type ProviderOption,
} from "@clinic/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { ApiError, apiFetch } from "@/lib/api";

export function CareTeamPanel({
  appt,
  onNotify,
}: {
  appt: AppointmentDetailResponse;
  onNotify: (toast: { type: "error" | "success"; message: string }) => void;
}) {
  const queryClient = useQueryClient();
  const [selectedProviderId, setSelectedProviderId] = useState("");

  const { data: me } = useQuery({
    queryKey: ["me"],
    queryFn: () => apiFetch<AuthUser>("/api/auth/me"),
  });

  const canManage =
    me?.role === Role.FRONT_DESK ||
    (me?.role === Role.PROVIDER && me.providerId === appt.providerId);

  const { data: allProviders = [] } = useQuery({
    queryKey: ["providers", "all"],
    queryFn: () => apiFetch<ProviderOption[]>("/api/providers?all=true"),
    enabled: canManage,
  });

  const existingIds = new Set([
    appt.providerId,
    ...appt.supportingProviders.map((sp) => sp.providerId),
  ]);
  const availableProviders = allProviders.filter((p) => !existingIds.has(p.id));

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["appointment", appt.id] });
    queryClient.invalidateQueries({
      queryKey: ["appointment-timeline", appt.id],
    });
  };

  const addMutation = useMutation({
    mutationFn: (providerId: string) =>
      apiFetch(`/api/appointments/${appt.id}/supporting`, {
        method: "POST",
        body: JSON.stringify({ providerId }),
      }),
    onSuccess: () => {
      setSelectedProviderId("");
      invalidate();
      onNotify({ type: "success", message: "Supporting provider added" });
    },
    onError: (err) => {
      onNotify({
        type: "error",
        message:
          err instanceof ApiError
            ? err.message
            : "Failed to add supporting provider",
      });
    },
  });

  const removeMutation = useMutation({
    mutationFn: (providerId: string) =>
      apiFetch(`/api/appointments/${appt.id}/supporting/${providerId}`, {
        method: "DELETE",
      }),
    onSuccess: () => {
      invalidate();
      onNotify({ type: "success", message: "Supporting provider removed" });
    },
    onError: (err) => {
      onNotify({
        type: "error",
        message:
          err instanceof ApiError
            ? err.message
            : "Failed to remove supporting provider",
      });
    },
  });

  function handleAdd(e: FormEvent) {
    e.preventDefault();
    if (!selectedProviderId) return;
    addMutation.mutate(selectedProviderId);
  }

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
      <h2 className="text-lg font-semibold text-slate-900">Care Team</h2>
      <p className="mt-1 text-xs text-slate-500">
        Scheduling provider: {appt.providerName} ({appt.providerSpecialty})
      </p>

      <div className="mt-4 space-y-2">
        {appt.supportingProviders.length === 0 ? (
          <p className="text-sm text-slate-500">
            No supporting providers assigned.
          </p>
        ) : (
          appt.supportingProviders.map((sp) => (
            <div
              key={sp.providerId}
              className="flex items-center justify-between rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
            >
              <div>
                <span className="font-medium text-slate-800">
                  {sp.displayName}
                </span>
                <span className="ml-2 text-xs text-slate-500">
                  {sp.specialty}
                </span>
              </div>

              {canManage && (
                <button
                  type="button"
                  onClick={() => removeMutation.mutate(sp.providerId)}
                  disabled={removeMutation.isPending}
                  className="text-xs font-medium text-red-600 hover:text-red-800 disabled:opacity-60"
                >
                  Remove
                </button>
              )}
            </div>
          ))
        )}
      </div>

      {canManage && (
        <form
          onSubmit={handleAdd}
          className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4"
        >
          <select
            value={selectedProviderId}
            onChange={(e) => setSelectedProviderId(e.target.value)}
            className="min-w-[220px] flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm"
            required
          >
            <option value="">Add supporting provider...</option>
            {availableProviders.map((p) => (
              <option key={p.id} value={p.id}>
                {p.displayName} ({p.specialty})
              </option>
            ))}
          </select>

          <button
            type="submit"
            disabled={addMutation.isPending || !selectedProviderId}
            className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
          >
            {addMutation.isPending ? "Adding..." : "Add"}
          </button>
        </form>
      )}
    </section>
  );
}
