"use client";

import { AppointmentStatus, Role } from "@clinic/shared";
import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";

interface HealthResponse {
  status: string;
  service: string;
  roles: Role[];
  timestamp: string;
}

export default function HomePage() {
  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["health"],
    queryFn: () => apiFetch<HealthResponse>("/api/health"),
  });

  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center p-6">
      <div className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="text-2xl font-semibold tracking-tight">
          Clinic Appointment Scheduling
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          API proxy check via <code className="rounded bg-slate-100 px-1 py-0.5">/api/health</code>
        </p>

        <div className="mt-6 rounded-md border border-slate-200 bg-slate-50 p-4 text-sm">
          {isLoading && <p className="text-slate-600">Checking API health...</p>}
          {isError && (
            <p className="text-red-600">
              API health check failed: {error.message}
            </p>
          )}
          {data && (
            <dl className="space-y-2">
              <div className="flex justify-between">
                <dt className="font-medium text-slate-700">Status</dt>
                <dd className="font-mono text-emerald-700">{data.status}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="font-medium text-slate-700">Service</dt>
                <dd className="font-mono">{data.service}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="font-medium text-slate-700">Roles</dt>
                <dd className="font-mono">{data.roles.join(", ")}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="font-medium text-slate-700">Statuses</dt>
                <dd className="font-mono text-xs">
                  {Object.values(AppointmentStatus).join(", ")}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="font-medium text-slate-700">Timestamp</dt>
                <dd className="font-mono text-xs">{data.timestamp}</dd>
              </div>
            </dl>
          )}
        </div>
      </div>
    </main>
  );
}
