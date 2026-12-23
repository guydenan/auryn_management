const BASE = "/api";

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** Turns a server validation error (zod's flatten(): { formErrors, fieldErrors }) into a readable sentence. */
function describeValidationError(error: unknown): string {
  const e = error as { formErrors?: string[]; fieldErrors?: Record<string, string[] | undefined> };
  if (!e || typeof e !== "object" || (!e.formErrors && !e.fieldErrors)) return JSON.stringify(error);
  const parts = [
    ...(e.formErrors ?? []),
    ...Object.entries(e.fieldErrors ?? {}).map(([field, messages]) => `${field}: ${(messages ?? []).join(", ")}`),
  ];
  return parts.length > 0 ? `Invalid input — ${parts.join("; ")}` : "Invalid input";
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const isForm = options.body instanceof FormData;
  const res = await fetch(`${BASE}${path}`, {
    credentials: "include",
    ...options,
    headers: isForm ? options.headers : { "Content-Type": "application/json", ...options.headers },
  });

  if (!res.ok) {
    let message = res.statusText;
    try {
      const data = await res.json();
      if (data?.error) message = typeof data.error === "string" ? data.error : describeValidationError(data.error);
    } catch {
      // ignore body parse failure, fall back to statusText
    }
    throw new ApiError(res.status, message);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

export const api = {
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, body?: unknown) =>
    request<T>(path, { method: "POST", body: body instanceof FormData ? body : JSON.stringify(body) }),
  patch: <T>(path: string, body?: unknown) => request<T>(path, { method: "PATCH", body: JSON.stringify(body) }),
  delete: <T>(path: string) => request<T>(path, { method: "DELETE" }),
};
