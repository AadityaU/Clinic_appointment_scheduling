export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export async function apiFetch<T>(
  path: string,
  init: RequestInit = {}
): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(path, {
    ...init,
    headers,
    credentials: "include",
  });

  if (!res.ok) {
    let error = "REQUEST_FAILED";
    let message = res.statusText || "Request failed";
    try {
      const data = (await res.json()) as { error?: string; message?: string };
      if (data.error) error = data.error;
      if (data.message) message = data.message;
    } catch {
      // Non-JSON error body; keep fallback message
    }
    throw new ApiError(res.status, error, message);
  }

  if (res.status === 204) {
    return undefined as T;
  }

  return (await res.json()) as T;
}
