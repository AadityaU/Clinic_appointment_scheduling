"use client";

import { Role, type AlertCountResponse, type AuthUser } from "@clinic/shared";
import { useMutation, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { apiFetch } from "@/lib/api";

export function AppShell({
  user,
  children,
}: {
  user: AuthUser;
  children: ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();

  const isFrontDesk = user.role === Role.FRONT_DESK;

  const { data: alertCountData } = useQuery({
    queryKey: ["alerts", "count"],
    queryFn: () => apiFetch<AlertCountResponse>("/api/alerts/count"),
    enabled: isFrontDesk,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });

  const logoutMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ ok: boolean }>("/api/auth/logout", {
        method: "POST",
      }),
    onSuccess: () => {
      router.push("/login");
      router.refresh();
    },
  });

  const roleLabel = user.role === Role.FRONT_DESK ? "Front Desk" : "Provider";

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-3">
          <div className="flex items-center gap-6">
            <Link
              href="/"
              className="text-base font-semibold tracking-tight text-slate-900"
            >
              Clinic Scheduling
            </Link>
            <nav className="flex items-center gap-4 text-sm">
              <Link
                href="/"
                className={
                  pathname === "/"
                    ? "font-medium text-slate-900"
                    : "text-slate-600 hover:text-slate-900"
                }
              >
                Dashboard
              </Link>
              <Link
                href="/schedule"
                className={
                  pathname.startsWith("/schedule")
                    ? "font-medium text-slate-900"
                    : "text-slate-600 hover:text-slate-900"
                }
              >
                Schedule
              </Link>
              <Link
                href="/appointments"
                className={
                  pathname === "/appointments" ||
                  pathname.startsWith("/appointments/")
                    ? "font-medium text-slate-900"
                    : "text-slate-600 hover:text-slate-900"
                }
              >
                Appointments
              </Link>
              {user.role === Role.PROVIDER && (
                <Link
                  href="/my-appointments"
                  className={
                    pathname.startsWith("/my-appointments")
                      ? "font-medium text-slate-900"
                      : "text-slate-600 hover:text-slate-900"
                  }
                >
                  My Appointments
                </Link>
              )}
              {isFrontDesk && (
                <Link
                  href="/alerts"
                  className={`flex items-center gap-1.5 ${
                    pathname.startsWith("/alerts")
                      ? "font-medium text-slate-900"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <span>Alerts</span>
                  {alertCountData && alertCountData.count > 0 && (
                    <span className="rounded-full bg-red-600 px-1.5 py-0.5 text-[11px] font-semibold leading-none text-white">
                      {alertCountData.count}
                    </span>
                  )}
                </Link>
              )}
            </nav>
          </div>

          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2 text-sm">
              <span className="font-medium text-slate-800">{user.name}</span>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                {roleLabel}
              </span>
            </div>

            <button
              type="button"
              onClick={() => logoutMutation.mutate()}
              disabled={logoutMutation.isPending}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              {logoutMutation.isPending ? "Signing out..." : "Logout"}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl p-6">{children}</main>
    </div>
  );
}
