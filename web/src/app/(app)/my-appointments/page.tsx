"use client";

import type { MyAppointmentsResponse } from "@clinic/shared";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { ApiError, apiFetch } from "@/lib/api";

export default function MyAppointmentsPage() {
  const [page, setPage] = useState(1);
  const pageSize = 20;

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["my-appointments", page, pageSize],
    queryFn: () =>
      apiFetch<MyAppointmentsResponse>(
        `/api/me/appointments?page=${page}&pageSize=${pageSize}`
      ),
  });

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          My Appointments
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Appointments where you are the scheduling or supporting provider.
        </p>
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
                <th className="px-4 py-3">Date &amp; Time</th>
                <th className="px-4 py-3">Patient</th>
                <th className="px-4 py-3">Scheduling Provider</th>
                <th className="px-4 py-3">My Role</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.items.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-6 text-center text-slate-500"
                  >
                    No appointments found.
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
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          item.myRole === "SCHEDULING"
                            ? "bg-slate-900 text-white"
                            : "bg-slate-100 text-slate-700"
                        }`}
                      >
                        {item.myRole === "SCHEDULING"
                          ? "Scheduling"
                          : "Supporting"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-slate-700">
                      {item.status}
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
              Total: {data.total} • Page {data.page} of {totalPages}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1}
                className="rounded border border-slate-300 bg-white px-2.5 py-1 disabled:opacity-50"
              >
                Previous
              </button>
              <button
                type="button"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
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
