"use client";

import {
  createSlotSchema,
  reassignAppointmentSchema,
  requestSlotSchema,
  updateSlotSchema,
  type PatientOption,
  type ProviderOption,
  type ScheduleSlot,
} from "@clinic/shared";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { ApiError, apiFetch } from "@/lib/api";

function Modal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
      <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-6 shadow-lg">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="text-sm text-slate-500 hover:text-slate-700"
          >
            Close
          </button>
        </div>
        <div className="mt-4">{children}</div>
      </div>
    </div>
  );
}

export function SlotFormDialog({
  providers,
  defaultDate,
  editingSlot,
  onClose,
  onSaved,
}: {
  providers: ProviderOption[];
  defaultDate: string;
  editingSlot: ScheduleSlot | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [providerId, setProviderId] = useState(
    editingSlot?.providerId ?? providers[0]?.id ?? ""
  );
  const [date, setDate] = useState(defaultDate);
  const [startTime, setStartTime] = useState(
    editingSlot?.startTimeLocal ?? "09:00"
  );
  const [durationMinutes, setDurationMinutes] = useState(
    editingSlot?.durationMinutes ?? 30
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: async () => {
      if (editingSlot) {
        const parsed = updateSlotSchema.safeParse({
          providerId,
          date,
          startTime,
          durationMinutes: Number(durationMinutes),
        });
        if (!parsed.success) {
          throw new Error(parsed.error.issues[0]?.message ?? "Invalid input");
        }
        return apiFetch(`/api/slots/${editingSlot.id}`, {
          method: "PATCH",
          body: JSON.stringify(parsed.data),
        });
      }

      const parsed = createSlotSchema.safeParse({
        providerId,
        date,
        startTime,
        durationMinutes: Number(durationMinutes),
      });
      if (!parsed.success) {
        throw new Error(parsed.error.issues[0]?.message ?? "Invalid input");
      }
      return apiFetch("/api/slots", {
        method: "POST",
        body: JSON.stringify(parsed.data),
      });
    },
    onSuccess: () => {
      onSaved();
      onClose();
    },
    onError: (err) => {
      setErrorMessage(
        err instanceof ApiError || err instanceof Error
          ? err.message
          : "Failed to save slot"
      );
    },
  });

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMessage(null);
    mutation.mutate();
  }

  return (
    <Modal
      title={editingSlot ? "Edit Slot" : "Create Slot"}
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-slate-700">
            Provider
          </label>
          <select
            value={providerId}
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

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-medium text-slate-700">
              Date
            </label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              required
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700">
              Start Time
            </label>
            <input
              type="time"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              required
            />
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700">
            Duration (minutes)
          </label>
          <input
            type="number"
            min={5}
            max={480}
            step={5}
            value={durationMinutes}
            onChange={(e) => setDurationMinutes(Number(e.target.value))}
            className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            required
          />
        </div>

        {errorMessage && (
          <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {errorMessage}
          </p>
        )}

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={mutation.isPending}
            className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
          >
            {mutation.isPending ? "Saving..." : "Save"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function RequestSlotDialog({
  slot,
  onClose,
  onSaved,
}: {
  slot: ScheduleSlot;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [mode, setMode] = useState<"existing" | "new">("existing");
  const [search, setSearch] = useState("");
  const [patientId, setPatientId] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const { data: patients = [] } = useQuery({
    queryKey: ["patients", search],
    queryFn: () =>
      apiFetch<PatientOption[]>(
        `/api/patients?q=${encodeURIComponent(search)}`
      ),
    enabled: mode === "existing",
  });

  const mutation = useMutation({
    mutationFn: async () => {
      const payload =
        mode === "existing"
          ? { patientId }
          : { patient: { fullName, phone, email } };

      const parsed = requestSlotSchema.safeParse(payload);
      if (!parsed.success) {
        throw new Error(parsed.error.issues[0]?.message ?? "Invalid patient details");
      }

      return apiFetch(`/api/slots/${slot.id}/request`, {
        method: "POST",
        body: JSON.stringify(parsed.data),
      });
    },
    onSuccess: () => {
      onSaved();
      onClose();
    },
    onError: (err) => {
      setErrorMessage(
        err instanceof ApiError || err instanceof Error
          ? err.message
          : "Failed to request slot"
      );
    },
  });

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMessage(null);
    mutation.mutate();
  }

  return (
    <Modal
      title={`Request Slot (${slot.startTimeLocal}–${slot.endTimeLocal})`}
      onClose={onClose}
    >
      <div className="mb-4 flex gap-2">
        <button
          type="button"
          onClick={() => setMode("existing")}
          className={`flex-1 rounded-md border px-3 py-1.5 text-sm font-medium ${
            mode === "existing"
              ? "border-slate-900 bg-slate-900 text-white"
              : "border-slate-300 text-slate-700"
          }`}
        >
          Existing Patient
        </button>
        <button
          type="button"
          onClick={() => setMode("new")}
          className={`flex-1 rounded-md border px-3 py-1.5 text-sm font-medium ${
            mode === "new"
              ? "border-slate-900 bg-slate-900 text-white"
              : "border-slate-300 text-slate-700"
          }`}
        >
          New Patient
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        {mode === "existing" ? (
          <div className="space-y-2">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by patient name or phone..."
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
            <select
              value={patientId}
              onChange={(e) => setPatientId(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              required
            >
              <option value="">Select a patient...</option>
              {patients.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.fullName} — {p.phone}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <div className="space-y-3">
            <div>
              <label className="block text-sm font-medium text-slate-700">
                Full Name
              </label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                required
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">
                Phone
              </label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                required
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">
                Email (optional)
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
        )}

        {errorMessage && (
          <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {errorMessage}
          </p>
        )}

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={mutation.isPending}
            className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
          >
            {mutation.isPending ? "Requesting..." : "Request Booking"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function ReassignDialog({
  slot,
  providers,
  onClose,
  onSaved,
}: {
  slot: ScheduleSlot;
  providers: ProviderOption[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [providerId, setProviderId] = useState(slot.providerId);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: async () => {
      const parsed = reassignAppointmentSchema.safeParse({ providerId });
      if (!parsed.success) {
        throw new Error(parsed.error.issues[0]?.message ?? "Invalid provider");
      }
      return apiFetch(`/api/appointments/${slot.id}/reassign`, {
        method: "POST",
        body: JSON.stringify(parsed.data),
      });
    },
    onSuccess: () => {
      onSaved();
      onClose();
    },
    onError: (err) => {
      setErrorMessage(
        err instanceof ApiError || err instanceof Error
          ? err.message
          : "Failed to reassign"
      );
    },
  });

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMessage(null);
    mutation.mutate();
  }

  return (
    <Modal
      title={`Reassign (${slot.startTimeLocal}–${slot.endTimeLocal})`}
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-slate-700">
            New Provider
          </label>
          <select
            value={providerId}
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

        {errorMessage && (
          <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {errorMessage}
          </p>
        )}

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={mutation.isPending}
            className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
          >
            {mutation.isPending ? "Reassigning..." : "Reassign"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
