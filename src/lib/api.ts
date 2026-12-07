export const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "/api/v1";

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export function resolveFileUrl(url: string): string | null {
  return /^\/api\/v1\/files\/[0-9a-f-]{36}$/.test(url) ? url : null;
}

const citationPath =
  /^\/api\/v1\/documents\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\/citations\/[a-z0-9_-]{1,128}\/crop$/i;

export function resolveCitationUrl(url: string): string | null {
  if (citationPath.test(url)) return url;
  if (typeof window === "undefined") return null;
  try {
    const target = new URL(url);
    return target.origin === window.location.origin &&
      citationPath.test(target.pathname) &&
      !target.search &&
      !target.hash
      ? target.pathname
      : null;
  } catch {
    return null;
  }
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
