"use client";

import {
  WEEKDAYS,
  bulkCreateSlotsSchema,
  type BulkCreateSlotsResponse,
  type ProviderOption,
  type Weekday,
  type WeeklyBlockInput,
} from "@clinic/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useMemo, useState, type FormEvent } from "react";
import { ApiError, apiFetch } from "@/lib/api";

const JS_DAY_TO_WEEKDAY: Record<number, Weekday> = {
  0: "SUN",
  1: "MON",
  2: "TUE",
  3: "WED",
  4: "THU",
  5: "FRI",
  6: "SAT",
};

function todayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function estimateSlotCount(
  fromDate: string,
  toDate: string,
  pattern: WeeklyBlockInput[],
  durationMinutes: number
): number {
  if (!fromDate || !toDate || toDate < fromDate || durationMinutes < 5) {
    return 0;
  }

  const start = new Date(`${fromDate}T12:00:00Z`);
  const end = new Date(`${toDate}T12:00:00Z`);
  let total = 0;

  for (
    let cursor = new Date(start);
    cursor.getTime() <= end.getTime();
    cursor.setUTCDate(cursor.getUTCDate() + 1)
  ) {
    const weekday = JS_DAY_TO_WEEKDAY[cursor.getUTCDay()];
    for (const block of pattern) {
      if (block.weekday !== weekday || block.end <= block.start) continue;
      const [sh, sm] = block.start.split(":").map(Number);
      const [eh, em] = block.end.split(":").map(Number);
      const blockMinutes = eh * 60 + em - (sh * 60 + sm);
      if (blockMinutes >= durationMinutes) {
        total += Math.floor(blockMinutes / durationMinutes);
      }
    }
    if (total > 2000) break;
  }

  return total;
}

export default function BulkGeneratePage() {
  const queryClient = useQueryClient();
  const today = todayDateString();

  const [providerId, setProviderId] = useState("");
  const [fromDate, setFromDate] = useState(today);
  const [toDate, setToDate] = useState(today);
  const [slotDurationMinutes, setSlotDurationMinutes] = useState(30);
  const [pattern, setPattern] = useState<WeeklyBlockInput[]>([
    { weekday: "MON", start: "09:00", end: "12:00" },
  ]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [result, setResult] = useState<BulkCreateSlotsResponse | null>(null);

  const {
    data: providers = [],
    isLoading: providersLoading,
    isError: providersIsError,
    error: providersError,
  } = useQuery({
    queryKey: ["providers"],
    queryFn: () => apiFetch<ProviderOption[]>("/api/providers"),
  });

  const effectiveProviderId = providerId || providers[0]?.id || "";

  const previewCount = useMemo(
    () => estimateSlotCount(fromDate, toDate, pattern, Number(slotDurationMinutes)),
    [fromDate, toDate, pattern, slotDurationMinutes]
  );

  const mutation = useMutation({
    mutationFn: async () => {
      const parsed = bulkCreateSlotsSchema.safeParse({
        providerId: effectiveProviderId,
        fromDate,
        toDate,
        pattern,
        slotDurationMinutes: Number(slotDurationMinutes),
      });
      if (!parsed.success) {
        throw new Error(parsed.error.issues[0]?.message ?? "Invalid pattern");
      }
      return apiFetch<BulkCreateSlotsResponse>("/api/slots/bulk", {
        method: "POST",
        body: JSON.stringify(parsed.data),
      });
    },
    onSuccess: (data) => {
      setResult(data);
      queryClient.invalidateQueries({ queryKey: ["schedule"] });
    },
    onError: (err) => {
      setErrorMessage(
        err instanceof ApiError || err instanceof Error
          ? err.message
          : "Bulk generation failed"
      );
    },
  });

  function updateBlock(
    index: number,
    patch: Partial<WeeklyBlockInput>
  ) {
    setPattern((prev) =>
      prev.map((row, idx) => (idx === index ? { ...row, ...patch } : row))
    );
  }

  function addBlock() {
    setPattern((prev) => [
      ...prev,
      { weekday: "WED", start: "09:00", end: "12:00" },
    ]);
  }

  function removeBlock(index: number) {
    setPattern((prev) => prev.filter((_, idx) => idx !== index));
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMessage(null);
    setResult(null);
    mutation.mutate();
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Bulk Generate Availability
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Generate recurring weekly availability slots across a date range.
          </p>
        </div>

        <Link
          href="/schedule"
          className="text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          ← Back to Schedule
        </Link>
      </div>

      {providersLoading && (
        <p className="text-sm text-slate-600">Loading providers...</p>
      )}

      {providersIsError && (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          {providersError instanceof ApiError
            ? providersError.message
            : "Failed to load providers"}
        </div>
      )}

      {!providersLoading && !providersIsError && providers.length === 0 && (
        <div className="rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-600">
          No active providers available.
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="space-y-6 rounded-lg border border-slate-200 bg-white p-6 shadow-sm"
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="sm:col-span-2">
            <label className="block text-sm font-medium text-slate-700">
              Provider
            </label>
            <select
              value={effectiveProviderId}
              onChange={(e) => setProviderId(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              required
            >
              {providers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.displayName} ({p.specialty})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700">
              From Date
            </label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              required
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700">
              To Date
            </label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              required
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700">
              Slot Duration (min)
            </label>
            <input
              type="number"
              min={5}
              max={480}
              step={5}
              value={slotDurationMinutes}
              onChange={(e) => setSlotDurationMinutes(Number(e.target.value))}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              required
            />
          </div>
        </div>

        <div className="space-y-3 border-t border-slate-100 pt-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-medium text-slate-800">
              Weekly Time Blocks
            </h2>
            <button
              type="button"
              onClick={addBlock}
              className="rounded-md border border-slate-300 px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              + Add Block
            </button>
          </div>

          {pattern.map((block, index) => (
            <div
              key={index}
              className="flex flex-wrap items-center gap-3 rounded-md border border-slate-200 bg-slate-50 p-3"
            >
              <select
                value={block.weekday}
                onChange={(e) =>
                  updateBlock(index, { weekday: e.target.value as Weekday })
                }
                className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm"
              >
                {WEEKDAYS.map((day) => (
                  <option key={day} value={day}>
                    {day}
                  </option>
                ))}
              </select>

              <input
                type="time"
                value={block.start}
                onChange={(e) => updateBlock(index, { start: e.target.value })}
                className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm"
                required
              />

              <span className="text-xs text-slate-500">to</span>

              <input
                type="time"
                value={block.end}
                onChange={(e) => updateBlock(index, { end: e.target.value })}
                className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm"
                required
              />

              {pattern.length > 1 && (
                <button
                  type="button"
                  onClick={() => removeBlock(index)}
                  className="ml-auto text-xs font-medium text-red-600 hover:text-red-800"
                >
                  Remove
                </button>
              )}
            </div>
          ))}
        </div>

        {errorMessage && (
          <p
            role="alert"
            className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
          >
            {errorMessage}
          </p>
        )}

        <div className="flex items-center justify-between border-t border-slate-100 pt-4">
          <span className="text-sm text-slate-600">
            Preview: <strong className="text-slate-900">{previewCount}</strong>{" "}
            slot{previewCount === 1 ? "" : "s"}
            {previewCount > 1000 ? " (exceeds 1000 limit)" : ""}
          </span>

          <button
            type="submit"
            disabled={mutation.isPending || !effectiveProviderId}
            className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
          >
            {mutation.isPending ? "Generating..." : "Generate Slots"}
          </button>
        </div>
      </form>

      {result && (
        <div className="space-y-4 rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900">
            Created {result.created.length}, skipped {result.skipped.length}
          </h2>

          {result.skipped.length > 0 && (
            <div className="overflow-hidden rounded-md border border-slate-200">
              <table className="min-w-full divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-50 text-left text-xs font-medium uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-2">Slot Time</th>
                    <th className="px-4 py-2">Reason</th>
                    <th className="px-4 py-2">Conflict</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {result.skipped.map((item, idx) => (
                    <tr key={`${item.startsAt}-${idx}`}>
                      <td className="px-4 py-2 font-mono text-xs text-slate-800">
                        {item.dateLocal} {item.startTimeLocal}–{item.endTimeLocal}
                      </td>
                      <td className="px-4 py-2 text-slate-700">{item.reason}</td>
                      <td className="px-4 py-2">
                        {item.conflictingAppointmentId ? (
                          <Link
                            href={`/appointments/${item.conflictingAppointmentId}`}
                            className="text-xs font-medium text-slate-900 hover:underline"
                          >
                            View conflicting slot
                          </Link>
                        ) : (
                          "—"
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
