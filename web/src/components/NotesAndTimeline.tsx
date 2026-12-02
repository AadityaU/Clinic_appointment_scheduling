"use client";

import {
  AppointmentStatus,
  Role,
  createNoteSchema,
  updateNoteSchema,
  type AuthUser,
  type TimelineEventItem,
  type VisitNoteItem,
} from "@clinic/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { ApiError, apiFetch } from "@/lib/api";

const STATUS_LABEL: Record<AppointmentStatus, string> = {
  [AppointmentStatus.OPEN]: "Open",
  [AppointmentStatus.REQUESTED]: "Requested",
  [AppointmentStatus.CONFIRMED]: "Confirmed",
  [AppointmentStatus.CHECKED_IN]: "Checked In",
  [AppointmentStatus.COMPLETED]: "Completed",
  [AppointmentStatus.NO_SHOW]: "No Show",
  [AppointmentStatus.CANCELLED]: "Cancelled",
};

function formatRole(role: Role): string {
  return role === Role.FRONT_DESK ? "front desk" : "provider";
}

function formatEventLine(ev: TimelineEventItem): string {
  const role = formatRole(ev.actorRole);
  const payload = ev.payload ?? {};

  switch (ev.type) {
    case "CREATED":
      return `Slot created by ${ev.actorName} (${role})`;
    case "STATUS_CHANGED": {
      const from = ev.fromStatus ? STATUS_LABEL[ev.fromStatus] : "—";
      const to = ev.toStatus ? STATUS_LABEL[ev.toStatus] : "—";
      return `Status ${from} → ${to} by ${ev.actorName} (${role})`;
    }
    case "CANCELLED": {
      const reason =
        typeof payload.reason === "string" ? payload.reason : "no reason";
      return `Cancelled by ${ev.actorName} (${role}) — reason: ${reason}`;
    }
    case "SUPPORT_ADDED": {
      const name =
        typeof payload.providerName === "string"
          ? payload.providerName
          : "Supporting provider";
      return `${name} added as supporting provider by ${ev.actorName} (${role})`;
    }
    case "SUPPORT_REMOVED": {
      const name =
        typeof payload.providerName === "string"
          ? payload.providerName
          : "Supporting provider";
      return `${name} removed as supporting provider by ${ev.actorName} (${role})`;
    }
    case "NOTE_ADDED":
      return `Note added by ${ev.actorName}`;
    case "ARCHIVED":
      return `Archived by ${ev.actorName} (${role})`;
    case "RESTORED":
      return `Restored by ${ev.actorName} (${role})`;
    case "REASSIGNED":
      return `Reassigned by ${ev.actorName} (${role})`;
    case "SLOT_EDITED":
      return `Slot edited by ${ev.actorName} (${role})`;
  }
}

export function NotesAndTimeline({
  appointmentId,
  onNotify,
}: {
  appointmentId: string;
  onNotify: (toast: { type: "error" | "success"; message: string }) => void;
}) {
  const queryClient = useQueryClient();
  const [newBody, setNewBody] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingBody, setEditingBody] = useState("");

  const { data: me } = useQuery({
    queryKey: ["me"],
    queryFn: () => apiFetch<AuthUser>("/api/auth/me"),
  });

  const {
    data: notes = [],
    isLoading: notesLoading,
    isError: notesIsError,
    error: notesError,
  } = useQuery({
    queryKey: ["appointment-notes", appointmentId],
    queryFn: () =>
      apiFetch<VisitNoteItem[]>(`/api/appointments/${appointmentId}/notes`),
  });

  const {
    data: timeline = [],
    isLoading: timelineLoading,
    isError: timelineIsError,
    error: timelineError,
  } = useQuery({
    queryKey: ["appointment-timeline", appointmentId],
    queryFn: () =>
      apiFetch<TimelineEventItem[]>(
        `/api/appointments/${appointmentId}/timeline`
      ),
  });

  const addNoteMutation = useMutation({
    mutationFn: (body: string) =>
      apiFetch<VisitNoteItem>(`/api/appointments/${appointmentId}/notes`, {
        method: "POST",
        body: JSON.stringify({ body }),
      }),
    onSuccess: () => {
      setNewBody("");
      queryClient.invalidateQueries({
        queryKey: ["appointment-notes", appointmentId],
      });
      queryClient.invalidateQueries({
        queryKey: ["appointment-timeline", appointmentId],
      });
      onNotify({ type: "success", message: "Visit note added" });
    },
    onError: (err) => {
      onNotify({
        type: "error",
        message: err instanceof ApiError ? err.message : "Failed to add note",
      });
    },
  });

  const editNoteMutation = useMutation({
    mutationFn: ({ noteId, body }: { noteId: string; body: string }) =>
      apiFetch<VisitNoteItem>(`/api/notes/${noteId}`, {
        method: "PATCH",
        body: JSON.stringify({ body }),
      }),
    onSuccess: () => {
      setEditingId(null);
      setEditingBody("");
      queryClient.invalidateQueries({
        queryKey: ["appointment-notes", appointmentId],
      });
      onNotify({ type: "success", message: "Visit note updated" });
    },
    onError: (err) => {
      onNotify({
        type: "error",
        message: err instanceof ApiError ? err.message : "Failed to update note",
      });
    },
  });

  function handleAddSubmit(e: FormEvent) {
    e.preventDefault();
    const parsed = createNoteSchema.safeParse({ body: newBody });
    if (!parsed.success) {
      onNotify({
        type: "error",
        message: parsed.error.issues[0]?.message ?? "Invalid note",
      });
      return;
    }
    addNoteMutation.mutate(parsed.data.body);
  }

  function handleEditSubmit(e: FormEvent, noteId: string) {
    e.preventDefault();
    const parsed = updateNoteSchema.safeParse({ body: editingBody });
    if (!parsed.success) {
      onNotify({
        type: "error",
        message: parsed.error.issues[0]?.message ?? "Invalid note",
      });
      return;
    }
    editNoteMutation.mutate({ noteId, body: parsed.data.body });
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <section className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900">Visit Notes</h2>

        <div className="mt-4 space-y-3">
          {notesLoading && (
            <p className="text-sm text-slate-500">Loading notes...</p>
          )}
          {notesIsError && (
            <p className="text-sm text-red-600">
              {notesError instanceof ApiError
                ? notesError.message
                : "Failed to load notes"}
            </p>
          )}
          {!notesLoading && !notesIsError && notes.length === 0 && (
            <p className="text-sm text-slate-500">No visit notes yet.</p>
          )}

          {notes.map((note) => {
            const isAuthor = me?.id === note.authorUserId;
            const isEditing = editingId === note.id;
            const wasEdited = note.updatedAt !== note.createdAt;

            return (
              <div
                key={note.id}
                className="rounded-md border border-slate-200 bg-slate-50 p-3 text-sm"
              >
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                  <span className="font-medium text-slate-700">
                    {note.authorName}
                  </span>
                  <span>
                    {note.createdAtLocal}
                    {wasEdited ? " (edited)" : ""}
                  </span>
                </div>

                {isEditing ? (
                  <form
                    onSubmit={(e) => handleEditSubmit(e, note.id)}
                    className="mt-2 space-y-2"
                  >
                    <textarea
                      rows={3}
                      value={editingBody}
                      onChange={(e) => setEditingBody(e.target.value)}
                      className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                      required
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-700"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={editNoteMutation.isPending}
                        className="rounded bg-slate-900 px-2.5 py-1 text-xs font-medium text-white"
                      >
                        Save
                      </button>
                    </div>
                  </form>
                ) : (
                  <>
                    <p className="mt-2 whitespace-pre-wrap text-slate-800">
                      {note.body}
                    </p>
                    {isAuthor && (
                      <div className="mt-2 flex justify-end">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(note.id);
                            setEditingBody(note.body);
                          }}
                          className="text-xs font-medium text-slate-600 hover:text-slate-900"
                        >
                          Edit
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            );
          })}
        </div>

        {me?.role === Role.PROVIDER && (
          <form onSubmit={handleAddSubmit} className="mt-4 space-y-3 border-t border-slate-100 pt-4">
            <label className="block text-sm font-medium text-slate-700">
              Add Visit Note
            </label>
            <textarea
              rows={3}
              value={newBody}
              onChange={(e) => setNewBody(e.target.value)}
              placeholder="Clinical observations..."
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              required
            />
            <button
              type="submit"
              disabled={addNoteMutation.isPending}
              className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {addNoteMutation.isPending ? "Saving..." : "Add Note"}
            </button>
          </form>
        )}
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900">
          Immutable Timeline
        </h2>

        <div className="mt-4 space-y-3">
          {timelineLoading && (
            <p className="text-sm text-slate-500">Loading timeline...</p>
          )}
          {timelineIsError && (
            <p className="text-sm text-red-600">
              {timelineError instanceof ApiError
                ? timelineError.message
                : "Failed to load timeline"}
            </p>
          )}
          {!timelineLoading && !timelineIsError && timeline.length === 0 && (
            <p className="text-sm text-slate-500">No events recorded.</p>
          )}

          {timeline.map((ev) => {
            const noteText =
              ev.type === "NOTE_ADDED" &&
              ev.payload &&
              typeof ev.payload.text === "string"
                ? ev.payload.text
                : null;

            return (
              <div
                key={ev.id}
                className="border-l-2 border-slate-200 pl-3 text-sm"
              >
                <div className="text-xs text-slate-500">{ev.createdAtLocal}</div>
                <div className="mt-0.5 text-slate-800">
                  {formatEventLine(ev)}
                </div>
                {noteText && (
                  <p className="mt-1 rounded bg-slate-50 px-2 py-1 text-xs text-slate-600">
                    “{noteText}”
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
