"use client";

import {
  AppointmentStatus,
  Role,
  type AppointmentListResponse,
  type AppointmentSortField,
  type AuthUser,
  type ProviderOption,
  type SortDirection,
} from "@clinic/shared";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { ApiError, apiFetch } from "@/lib/api";

function AppointmentsListContent() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const qParam = searchParams.get("q") ?? "";
  const providerId = searchParams.get("providerId") ?? "";
  const status = searchParams.get("status") ?? "";
  const from = searchParams.get("from") ?? "";
  const to = searchParams.get("to") ?? "";
  const sort =
    (searchParams.get("sort") as AppointmentSortField | null) ?? "startsAt";
  const dir = (searchParams.get("dir") as SortDirection | null) ?? "desc";
  const page = Math.max(1, Number(searchParams.get("page") ?? "1") || 1);
  const pageSize = 20;
  const includeArchived = searchParams.get("includeArchived") === "true";

  const [searchInput, setSearchInput] = useState(qParam);

  useEffect(() => {
    setSearchInput(qParam);
  }, [qParam]);

  function updateParams(updates: Record<string, string | null>, resetPage = true) {
    const next = new URLSearchParams(searchParams.toString());
    for (const [key, value] of Object.entries(updates)) {
      if (!value) {
        next.delete(key);
      } else {
        next.set(key, value);
      }
    }
    if (resetPage) {
      next.set("page", "1");
    }
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname);
  }

  useEffect(() => {
    const timer = setTimeout(() => {
      if (searchInput !== qParam) {
        updateParams({ q: searchInput.trim() || null }, true);
      }
    }, 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchInput]);

  const { data: me } = useQuery({
    queryKey: ["me"],
    queryFn: () => apiFetch<AuthUser>("/api/auth/me"),
  });

  const { data: providers = [] } = useQuery({
    queryKey: ["providers", "all"],
    queryFn: () => apiFetch<ProviderOption[]>("/api/providers?all=true"),
  });

  const queryParams = {
    q: qParam,
    providerId,
    status,
    from,
    to,
    sort,
    dir,
    page,
    pageSize,
    includeArchived,
  };

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["appointments", queryParams],
    queryFn: () => {
      const qs = new URLSearchParams();
      if (qParam) qs.set("q", qParam);
      if (providerId) qs.set("providerId", providerId);
      if (status) qs.set("status", status);
      if (from) qs.set("from", from);
      if (to) qs.set("to", to);
      qs.set("sort", sort);
      qs.set("dir", dir);
      qs.set("page", String(page));
      qs.set("pageSize", String(pageSize));
      if (includeArchived) qs.set("includeArchived", "true");
      return apiFetch<AppointmentListResponse>(
        `/api/appointments?${qs.toString()}`
      );
    },
  });

  function toggleSort(field: AppointmentSortField) {
    const nextDir: SortDirection =
      sort === field && dir === "asc" ? "desc" : "asc";
    updateParams({ sort: field, dir: nextDir }, true);
  }

  function sortIndicator(field: AppointmentSortField) {
    if (sort !== field) return "";
    return dir === "asc" ? " ↑" : " ↓";
  }

  const total = data?.total ?? 0;
  const startRow = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const endRow = Math.min(page * pageSize, total);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Appointments
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Search, filter, and sort appointments across the clinic.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-5">
        <input
          type="search"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          placeholder="Search patient name..."
          className="rounded-md border border-slate-300 px-3 py-2 text-sm"
        />

        <select
          value={providerId}
          onChange={(e) =>
            updateParams({ providerId: e.target.value || null }, true)
          }
          className="rounded-md border border-slate-300 px-3 py-2 text-sm"
        >
          <option value="">All providers</option>
          {providers.map((p) => (
            <option key={p.id} value={p.id}>
              {p.displayName}
            </option>
          ))}
        </select>

        <select
          value={status}
          onChange={(e) =>
            updateParams({ status: e.target.value || null }, true)
          }
          className="rounded-md border border-slate-300 px-3 py-2 text-sm"
        >
          <option value="">All statuses</option>
          {Object.values(AppointmentStatus).map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>

        <input
          type="date"
          value={from}
          onChange={(e) => updateParams({ from: e.target.value || null }, true)}
          aria-label="From date"
          className="rounded-md border border-slate-300 px-3 py-2 text-sm"
        />

        <input
          type="date"
          value={to}
          onChange={(e) => updateParams({ to: e.target.value || null }, true)}
          aria-label="To date"
          className="rounded-md border border-slate-300 px-3 py-2 text-sm"
        />

        {me?.role === Role.FRONT_DESK && (
          <label className="flex items-center gap-2 text-sm text-slate-700 sm:col-span-2 lg:col-span-5">
            <input
              type="checkbox"
              checked={includeArchived}
              onChange={(e) =>
                updateParams(
                  { includeArchived: e.target.checked ? "true" : null },
                  true
                )
              }
              className="rounded border-slate-300"
            />
            Show archived
          </label>
        )}
      </div>

      {isLoading && (
        <p className="text-sm text-slate-600">Loading appointments...</p>
      )}

      {isError && (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          {error instanceof ApiError
            ? error.message
            : "Failed to load appointments"}
        </div>
      )}

      {data && (
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs font-medium uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() => toggleSort("startsAt")}
                    className="font-medium hover:text-slate-900"
                  >
                    Date &amp; Time{sortIndicator("startsAt")}
                  </button>
                </th>
                <th className="px-4 py-3">Patient</th>
                <th className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() => toggleSort("provider")}
                    className="font-medium hover:text-slate-900"
                  >
                    Provider{sortIndicator("provider")}
                  </button>
                </th>
                <th className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() => toggleSort("status")}
                    className="font-medium hover:text-slate-900"
                  >
                    Status{sortIndicator("status")}
                  </button>
                </th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.items.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-4 py-6 text-center text-slate-500"
                  >
                    No matching appointments found.
                  </td>
                </tr>
              ) : (
                data.items.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono text-xs text-slate-800">
                      {item.dateLocal} {item.startTimeLocal}–{item.endTimeLocal}
                    </td>
                    <td className="px-4 py-3 text-slate-800">
                      {item.patientName ?? "Unbooked"}
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {item.providerName}
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-slate-700">
                      {item.status}
                      {item.archivedAt ? " (Archived)" : ""}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        href={`/appointments/${item.id}`}
                        className="text-xs font-medium text-slate-900 hover:underline"
                      >
                        Open
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>

          <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
            <span>
              {total === 0
                ? "Showing 0 of 0"
                : `Showing ${startRow}–${endRow} of ${total}`}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() =>
                  updateParams({ page: String(Math.max(1, page - 1)) }, false)
                }
                disabled={page <= 1}
                className="rounded border border-slate-300 bg-white px-2.5 py-1 disabled:opacity-50"
              >
                Previous
              </button>
              <button
                type="button"
                onClick={() =>
                  updateParams(
                    { page: String(Math.min(totalPages, page + 1)) },
                    false
                  )
                }
                disabled={page >= totalPages}
                className="rounded border border-slate-300 bg-white px-2.5 py-1 disabled:opacity-50"
              >
                Next
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function AppointmentsPage() {
  return (
    <Suspense
      fallback={<p className="text-sm text-slate-600">Loading appointments...</p>}
    >
      <AppointmentsListContent />
    </Suspense>
  );
}
