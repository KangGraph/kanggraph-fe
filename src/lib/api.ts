export const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "/api/v1";

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly code?: string,
  ) {
    super(message);
  }
}

export function resolveFileUrl(url: string): string | null {
  return /^\/api\/v1\/files\/[0-9a-f-]{36}$/.test(url) ? url : null;
}

export type RetrievalSource = {
  documentId: string;
  page: number;
  chunkId: string;
  fileName?: string;
};

export type ResolvedCropSource = {
  kind: "crop";
  page: number;
  cropUrl: string;
  pdfUrl: string;
  fileName?: string;
};

export type ResolvedPdfSource = {
  kind: "pdf";
  page: number;
  pdfUrl: string;
  fileName?: string;
};

export type ResolvedSource = ResolvedCropSource | ResolvedPdfSource;

const uuidPattern =
  "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const uuidRegex = new RegExp(`^${uuidPattern}$`);
const cropPathRegex = new RegExp(
  `^/api/v1/documents/(${uuidPattern})/crop$`,
);
const pagePattern = /^[1-9]\d{0,5}$/;
const legacyPdfPattern = new RegExp(`^/api/v1/files/(${uuidPattern})$`);
const maxSourceUrlLength = 2048;
const maxChunkIdLength = 256;
const maxPage = 999_999;
const maxRetrievalSources = 100;
const maxFileNameLength = 512;

function normalizeSourceFileName(value: unknown): string | undefined {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    value.length > maxFileNameLength ||
    /[\u0000-\u001f\u007f]/.test(value)
  )
    return undefined;
  return value;
}

function parseCitationTitle(title: unknown, page: number): string | undefined {
  if (
    typeof title !== "string" ||
    title.length > maxFileNameLength + 32 ||
    /[\u0000-\u001f\u007f]/.test(title)
  )
    return undefined;
  const suffix = ` · Page ${page}`;
  if (!title.endsWith(suffix)) return undefined;
  return normalizeSourceFileName(title.slice(0, -suffix.length));
}

export function sourceLabel(
  source: Pick<ResolvedSource, "fileName" | "page">,
): string {
  return source.fileName
    ? `${source.fileName} · Page ${source.page}`
    : `Page ${source.page}`;
}

function parseSameOriginUrl(value: string): URL | null {
  if (
    typeof value !== "string" ||
    !value ||
    value.length > maxSourceUrlLength ||
    value.trim() !== value ||
    value.includes("\\") ||
    /[\u0000-\u001f\u007f]/.test(value)
  )
    return null;
  if (value.startsWith("/") && !value.startsWith("//")) {
    try {
      return new URL(value, "https://same-origin.invalid");
    } catch {
      return null;
    }
  }
  if (typeof window === "undefined") return null;
  try {
    const parsed = new URL(value);
    return parsed.origin === window.location.origin &&
      !parsed.username &&
      !parsed.password
      ? parsed
      : null;
  } catch {
    return null;
  }
}

function normalizeChunkId(value: unknown): string | null {
  if (typeof value !== "string" || !value || value.length > maxChunkIdLength)
    return null;
  if (/[\u0000-\u001f\u007f]/.test(value)) return null;
  try {
    encodeURIComponent(value);
  } catch {
    return null;
  }
  return value;
}

export function buildCropUrl(source: RetrievalSource): string | null {
  if (
    typeof source.documentId !== "string" ||
    !uuidRegex.test(source.documentId) ||
    typeof source.page !== "number" ||
    !Number.isInteger(source.page) ||
    source.page < 1 ||
    source.page > maxPage
  )
    return null;
  const chunkId = normalizeChunkId(source.chunkId);
  if (!chunkId) return null;
  try {
    return `/api/v1/documents/${source.documentId}/crop?page=${source.page}&chunkId=${encodeURIComponent(chunkId)}`;
  } catch {
    return null;
  }
}

export function resolveCitationSource(
  value: string,
  title?: string,
): ResolvedSource | null {
  const parsed = parseSameOriginUrl(value);
  if (!parsed) return null;
  const legacyPdf = legacyPdfPattern.exec(parsed.pathname);
  if (legacyPdf && !parsed.search && /^#page=[1-9]\d{0,5}$/.test(parsed.hash)) {
    const page = Number(parsed.hash.slice(6));
    return { kind: "pdf", page, pdfUrl: `${parsed.pathname}#page=${page}` };
  }
  const cropMatch = cropPathRegex.exec(parsed.pathname);
  if (cropMatch) {
    if (parsed.hash) return null;
    const keys = [...parsed.searchParams.keys()];
    if (
      keys.length !== 2 ||
      !keys.includes("page") ||
      !keys.includes("chunkId")
    )
      return null;
    const pageRaw = parsed.searchParams.get("page");
    const chunkIdRaw = parsed.searchParams.get("chunkId");
    if (!pageRaw || !pagePattern.test(pageRaw) || chunkIdRaw === null)
      return null;
    const chunkId = normalizeChunkId(chunkIdRaw);
    if (!chunkId) return null;
    const page = Number(pageRaw);
    const documentId = cropMatch[1]!;
    const search = `?page=${page}&chunkId=${encodeURIComponent(chunkId)}`;
    const fileName = parseCitationTitle(title, page);
    return {
      kind: "crop",
      page,
      cropUrl: `/api/v1/documents/${documentId}/crop${search}`,
      pdfUrl: `/api/v1/files/${documentId}#page=${page}`,
      ...(fileName ? { fileName } : {}),
    };
  }
  return null;
}

export function parseRetrievalSources(data: unknown): ResolvedSource[] {
  if (!data || typeof data !== "object" || Array.isArray(data)) return [];
  const rawSources = (data as { sources?: unknown }).sources;
  if (!Array.isArray(rawSources)) return [];
  const result: ResolvedSource[] = [];
  const seen = new Set<string>();
  for (const raw of rawSources.slice(0, maxRetrievalSources)) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) continue;
    const record = raw as Record<string, unknown>;
    if (
      typeof record.documentId !== "string" ||
      typeof record.page !== "number" ||
      typeof record.chunkId !== "string"
    )
      continue;
    const cropUrl = buildCropUrl({
      documentId: record.documentId,
      page: record.page,
      chunkId: record.chunkId,
    });
    if (!cropUrl) continue;
    const resolved = resolveCitationSource(cropUrl);
    if (!resolved || resolved.kind !== "crop") continue;
    if (seen.has(resolved.cropUrl)) continue;
    // The worker holds its render slot during generation. Preview crops only on final citations.
    seen.add(resolved.cropUrl);
    const fileName = normalizeSourceFileName(record.fileName);
    result.push({
      kind: "pdf",
      page: resolved.page,
      pdfUrl: resolved.pdfUrl,
      ...(fileName ? { fileName } : {}),
    });
  }
  return result;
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
    const payload: Record<string, unknown> =
      error && typeof error === "object" ? error : {};
    const rawMessage = payload.message;
    const message = Array.isArray(rawMessage)
      ? rawMessage
          .filter((item): item is string => typeof item === "string")
          .join(". ")
      : typeof rawMessage === "string"
        ? rawMessage
        : "";
    throw new ApiError(
      response.status,
      message || "Request failed",
      typeof payload.code === "string" ? payload.code : undefined,
    );
  }
  if (response.status === 204) return undefined as T;
  return response.json();
}
