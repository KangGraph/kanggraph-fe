export const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:3001/api/v1";

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export function resolveFileUrl(url: string): string | null {
  try {
    const apiBase = new URL(API_BASE);
    const file = new URL(url, apiBase);
    if (
      file.origin === apiBase.origin &&
      /^\/api\/v1\/files\/[0-9a-f-]{36}$/.test(file.pathname)
    ) {
      return `${file.origin}${file.pathname}`;
    }
  } catch {
    // Unrecognized attachments are displayed as plain filenames.
  }
  return null;
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    credentials: "include",
    headers: {
      ...(init.body instanceof FormData
        ? {}
        : { "Content-Type": "application/json" }),
      ...init.headers,
    },
  });
  if (!response.ok) {
    const error = await response
      .json()
      .catch(() => ({ message: response.statusText }));
    throw new ApiError(
      response.status,
      Array.isArray(error.message)
        ? error.message.join(". ")
        : error.message || "Request failed",
    );
  }
  if (response.status === 204) return undefined as T;
  return response.json();
}
